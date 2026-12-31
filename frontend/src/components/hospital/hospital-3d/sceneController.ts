import * as THREE from 'three';
import type { HospitalDepartmentCapacity } from '../../../services/hospital-ops.service';
import { buildFloorExteriorShell } from './exteriorBuilder';
import {
  ARCH,
  findRoomById,
  getOccupancyAccentHex,
  HOSPITAL_FLOORS,
  type HospitalFloorId,
} from './floorConfig';
import { buildFloorInterior, type FloorBuildResult } from './interiorBuilders';
import { createHospitalMaterials } from './materials';
import { buildHospitalSite } from './siteBuilder';

export type Hospital3DMode = 'overview' | 'floor' | 'detail';
export type Hospital3DCutawayStyle = 'cutaway' | 'exploded';

export interface HoverRoomInfo {
  roomId: string;
  roomName: string;
  roomType: string;
  floorId: HospitalFloorId;
  departmentCode: string | null;
  x: number;
  y: number;
}

export interface HospitalSceneCallbacks {
  onSelectFloor: (floor: HospitalFloorId) => void;
  onSelectDepartment: (departmentId: string) => void;
  onSelectRoom: (roomId: string, floorId: HospitalFloorId, departmentCode: string | null) => void;
  onHoverRoom: (info: HoverRoomInfo | null) => void;
  onWebglError: () => void;
}

export interface HospitalSceneState {
  selectedFloor: HospitalFloorId | null;
  selectedDepartmentId: string | null;
  selectedRoomId: string | null;
  mode: Hospital3DMode;
  cutawayStyle: Hospital3DCutawayStyle;
  departments: HospitalDepartmentCapacity[];
}

export interface HospitalSceneHandle {
  updateState: (state: HospitalSceneState) => void;
  zoom: (delta: number) => void;
  resetCamera: () => void;
  dispose: () => void;
}

const EXPLODE_GAP = 1.28;

export function mountHospitalScene(
  container: HTMLElement,
  initialState: HospitalSceneState,
  callbacks: HospitalSceneCallbacks
): HospitalSceneHandle {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    callbacks.onWebglError();
    return {
      updateState: () => {},
      zoom: () => {},
      resetCamera: () => {},
      dispose: () => {},
    };
  }

  const width = Math.max(260, container.clientWidth);
  const height = Math.max(280, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.style.touchAction = 'none';
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  // Subtle atmospheric depth fog blending ground edge softly into dark navy dashboard
  scene.fog = new THREE.FogExp2(0x041522, 0.022);

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.4, 80);

  // ---- Balanced Contemporary Dusk Architectural Lighting ----
  const hemi = new THREE.HemisphereLight(0xdaf3ff, 0x102838, 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.85);
  keyLight.position.set(11, 16, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.camera.left = -9.5;
  keyLight.shadow.camera.right = 9.5;
  keyLight.shadow.camera.top = 9.5;
  keyLight.shadow.camera.bottom = -9.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.03;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x7fd8f0, 0.72);
  fillLight.position.set(-10, 7, -8);
  scene.add(fillLight);

  // Gentle warm interior atrium bounce light so rooms read clearly in cutaway
  const interiorLight = new THREE.DirectionalLight(0xeef8ff, 0.55);
  interiorLight.position.set(0, 12, 2);
  scene.add(interiorLight);

  // ---- Shared Materials + Campus Site ----
  const mats = createHospitalMaterials();
  const site = buildHospitalSite(mats);
  scene.add(site.group);

  // ---- Build All 5 Coherent Architectural Floors ----
  const floorPickTargets: THREE.Object3D[] = [];
  const floorBuild: FloorBuildResult = {
    slabMaterials: [],
    roomPickMeshes: [],
    roomBorders: new Map(),
    deptTrimBars: [],
  };

  interface FloorNode {
    id: HospitalFloorId;
    levelIndex: number;
    group: THREE.Group;
    exterior: THREE.Group;
    currentLift: number;
    hidden: boolean;
  }
  const floorNodes = new Map<HospitalFloorId, FloorNode>();

  const orderedFloors = [...HOSPITAL_FLOORS].sort((a, b) => a.levelIndex - b.levelIndex);
  for (const spec of orderedFloors) {
    const fg = new THREE.Group();
    fg.name = `floor-${spec.id}`;
    buildFloorInterior(spec.id, fg, mats, floorPickTargets, floorBuild);
    const exterior = buildFloorExteriorShell(spec.id, mats);
    fg.add(exterior);

    const baseY = spec.levelIndex * ARCH.FLOOR_H;
    fg.position.y = baseY;
    scene.add(fg);

    floorNodes.set(spec.id, {
      id: spec.id,
      levelIndex: spec.levelIndex,
      group: fg,
      exterior,
      currentLift: 0,
      hidden: false,
    });
  }

  let state: HospitalSceneState = initialState;
  let hoveredRoomId: string | null = null;

  // Apply real department capacity colors ONLY to the subtle architectural trim bars
  const syncDeptTrimColors = () => {
    floorBuild.deptTrimBars.forEach(({ departmentCode, mat }) => {
      const dept = state.departments.find(
        (d) => d.department_code.toUpperCase() === departmentCode.toUpperCase()
      );
      const hasBeds =
        dept && dept.total_beds !== null && dept.total_beds > 0 && dept.available_beds !== null;
      const pct = hasBeds
        ? Math.round(((dept!.total_beds! - dept!.available_beds!) / dept!.total_beds!) * 100)
        : null;
      mat.color.setHex(getOccupancyAccentHex(pct));
    });
  };
  syncDeptTrimColors();

  // ---- Smooth Camera Orbit + Pan + Zoom Controller ----
  let yaw = 0.56;
  let pitch = 0.44;
  let dist = 16.5;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let targetDist = dist;
  const targetLook = new THREE.Vector3(0, 2.0, 0.25);
  const currentLook = targetLook.clone();
  let autoSpinPaused = false;

  const computeCameraGoal = (next: HospitalSceneState) => {
    if (next.mode === 'overview' && !next.selectedFloor && !next.selectedRoomId) {
      targetLook.set(0, 2.15, 0.2);
      targetDist = 16.4;
      targetPitch = 0.42;
      targetYaw = 0.56;
      return;
    }

    const activeFloorSpec =
      HOSPITAL_FLOORS.find((f) => f.id === next.selectedFloor) ?? HOSPITAL_FLOORS[4]!;
    const floorGap = next.cutawayStyle === 'exploded' ? EXPLODE_GAP : 0;
    const floorY = activeFloorSpec.levelIndex * (ARCH.FLOOR_H + floorGap);

    if (next.selectedRoomId) {
      const room = findRoomById(next.selectedRoomId);
      if (room) {
        const rFloor = HOSPITAL_FLOORS.find((f) => f.id === room.floorId) ?? activeFloorSpec;
        const rY = rFloor.levelIndex * (ARCH.FLOOR_H + floorGap);
        // Push target slightly South so room centers cleanly above the bottom info card
        targetLook.set(room.bounds.x, rY + 0.25, room.bounds.z + 0.72);
        targetDist = (room.focusDistance ?? 5.6) + 1.5;
        targetPitch = 0.8;
        return;
      }
    }

    if (next.selectedDepartmentId) {
      const dept = next.departments.find((d) => d.department_id === next.selectedDepartmentId);
      if (dept) {
        const bounds = activeFloorSpec.departmentBounds[dept.department_code.toUpperCase()];
        if (bounds) {
          // Offset look slightly South (+Z) so the entire wing & beds sit cleanly above the card
          targetLook.set(bounds.x, floorY + 0.2, bounds.z + 1.25);
          targetDist = Math.max(9.2, Math.max(bounds.w, bounds.d) * 1.65);
          targetPitch = 0.76;
          targetYaw =
            dept.department_code.toUpperCase() === 'EMERGENCY_ED'
              ? -0.28
              : dept.department_code.toUpperCase() === 'EMERGENCY'
                ? 0.28
                : 0.22;
          return;
        }
      }
    }

    // Stacked multi-floor view: frame ALL 5 floors comfortably from Ground to Rooftop
    if (next.cutawayStyle === 'exploded') {
      targetLook.set(0, 4.15, 0.4);
      targetDist = 22.8;
      targetPitch = 0.42;
      targetYaw = 0.52;
      return;
    }

    // Floor Exploration view: open dollhouse cutaway framed cleanly above the bottom card
    targetLook.set(0, floorY + 0.15, 1.35);
    targetDist = 14.8;
    targetPitch = 0.78;
    targetYaw = 0.22;
  };

  computeCameraGoal(state);
  currentLook.copy(targetLook);
  dist = targetDist;
  pitch = targetPitch;
  yaw = targetYaw;

  // ---- Pointer Interaction (Orbit, Pan, Hover, Click) ----
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const canvas = renderer.domElement;

  let dragging = false;
  let panning = false;
  let movedDist = 0;
  let lastX = 0;
  let lastY = 0;

  const updatePointerNdc = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return rect;
  };

  const getVisibleRoomTargets = (): THREE.Mesh[] => {
    const activeLevel = state.selectedFloor
      ? HOSPITAL_FLOORS.find((f) => f.id === state.selectedFloor)?.levelIndex ?? 4
      : 4;
    return floorBuild.roomPickMeshes.filter((m) => {
      const fId = m.userData.floorId as HospitalFloorId;
      const node = floorNodes.get(fId);
      if (!node || !node.group.visible) return false;
      if (state.mode === 'overview' && !state.selectedFloor) {
        return fId === 'rooftop';
      }
      if (state.cutawayStyle === 'exploded') return true;
      return node.levelIndex === activeLevel;
    });
  };

  const onDown = (e: PointerEvent) => {
    dragging = true;
    panning = e.button === 2 || e.shiftKey;
    autoSpinPaused = true;
    movedDist = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = panning ? 'move' : 'grabbing';
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  const onMove = (e: PointerEvent) => {
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (panning) {
        const panScale = targetDist * 0.0011;
        const rightX = Math.cos(targetYaw);
        const rightZ = -Math.sin(targetYaw);
        targetLook.x = Math.max(-5.5, Math.min(5.5, targetLook.x - dx * panScale * rightX));
        targetLook.z = Math.max(-4.5, Math.min(4.5, targetLook.z - dx * panScale * rightZ));
        targetLook.y = Math.max(0, Math.min(6.5, targetLook.y + dy * panScale));
      } else {
        targetYaw -= dx * 0.0075;
        targetPitch = Math.max(0.18, Math.min(1.28, targetPitch + dy * 0.006));
      }
      return;
    }

    // Hover raycast for crisp compact floating label
    const rect = updatePointerNdc(e);
    raycaster.setFromCamera(pointerNdc, camera);
    const roomHits = raycaster.intersectObjects(getVisibleRoomTargets(), false);
    const hit = roomHits[0]?.object;
    if (hit?.userData?.roomId) {
      const rId = hit.userData.roomId as string;
      hoveredRoomId = rId;
      canvas.style.cursor = 'pointer';
      callbacks.onHoverRoom({
        roomId: rId,
        roomName: hit.userData.roomName as string,
        roomType: hit.userData.roomType as string,
        floorId: hit.userData.floorId as HospitalFloorId,
        departmentCode: (hit.userData.departmentCode as string | null) ?? null,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    } else if (hoveredRoomId) {
      hoveredRoomId = null;
      canvas.style.cursor = 'grab';
      callbacks.onHoverRoom(null);
    }
  };

  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    panning = false;
    canvas.style.cursor = 'grab';
    if (movedDist < 6) {
      updatePointerNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);

      // 1. Check room hit first when floor cutaway or rooftop is active
      const roomHits = raycaster.intersectObjects(getVisibleRoomTargets(), false);
      if (roomHits[0]?.object?.userData?.roomId) {
        const ud = roomHits[0].object.userData;
        const rFloor = ud.floorId as HospitalFloorId;
        const deptCode = (ud.departmentCode as string | null) ?? null;
        callbacks.onSelectRoom(ud.roomId as string, rFloor, deptCode);
        if (deptCode) {
          const dept = state.departments.find((d) => d.department_code.toUpperCase() === deptCode);
          if (dept) callbacks.onSelectDepartment(dept.department_id);
        }
        return;
      }

      // 2. Fall back to clicking any floor slab
      const visibleSlabs = floorPickTargets.filter((o) => {
        const fId = o.userData.floorId as HospitalFloorId | undefined;
        const node = fId ? floorNodes.get(fId) : undefined;
        return node?.group.visible;
      });
      const slabHits = raycaster.intersectObjects(visibleSlabs, false);
      const hitFloor = slabHits[0]?.object?.userData?.floorId as HospitalFloorId | undefined;
      if (hitFloor) {
        callbacks.onSelectFloor(hitFloor);
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    autoSpinPaused = true;
    targetDist = Math.max(4.4, Math.min(28.0, targetDist + e.deltaY * 0.008));
  };

  const onLeave = () => {
    if (hoveredRoomId) {
      hoveredRoomId = null;
      callbacks.onHoverRoom(null);
    }
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onWebglError();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const ro = new ResizeObserver(() => {
    const nw = Math.max(260, container.clientWidth);
    const nh = Math.max(280, container.clientHeight);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh, false);
  });
  ro.observe(container);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  // ---- Animation Loop ----
  let rafId = 0;
  let prev = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const lerp = Math.min(1, dt * 6.5);

    const isOverview = state.mode === 'overview' && !state.selectedFloor && !state.selectedRoomId;
    if (isOverview && !dragging && !autoSpinPaused && !reducedMotion) {
      targetYaw += dt * 0.055;
    }

    // Smooth camera interpolation
    yaw += (targetYaw - yaw) * lerp;
    pitch += (targetPitch - pitch) * lerp;
    dist += (targetDist - dist) * lerp;
    currentLook.lerp(targetLook, lerp);

    camera.position.set(
      currentLook.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      currentLook.y + Math.sin(pitch) * dist * 0.85,
      currentLook.z + Math.cos(yaw) * Math.cos(pitch) * dist
    );
    camera.lookAt(currentLook);

    // Smooth cutaway vs stacked vs exploded floor transitions
    const selFloorSpec = state.selectedFloor
      ? HOSPITAL_FLOORS.find((f) => f.id === state.selectedFloor) ?? null
      : null;
    const activeLevel = selFloorSpec?.levelIndex ?? 4;
    const isExploded = state.cutawayStyle === 'exploded' && !isOverview;

    floorBuild.deptTrimBars.forEach(({ mesh }) => {
      mesh.visible = isOverview;
    });

    floorNodes.forEach((node) => {
      if (isOverview) {
        node.group.visible = true;
        node.exterior.visible = true;
        const targetY = node.levelIndex * ARCH.FLOOR_H;
        node.group.position.y += (targetY - node.group.position.y) * lerp;
        return;
      }

      if (isExploded) {
        node.group.visible = true;
        node.exterior.visible = node.levelIndex === activeLevel || node.id === 'rooftop';
        const targetY = node.levelIndex * (ARCH.FLOOR_H + EXPLODE_GAP);
        node.group.position.y += (targetY - node.group.position.y) * lerp;
        return;
      }

      // Clean Architectural Cutaway: floors above slide up cleanly & hide so interiors are 100% open!
      const isAbove = node.levelIndex > activeLevel;
      const desiredLift = isAbove ? 2.6 : 0;
      node.currentLift += (desiredLift - node.currentLift) * Math.min(1, dt * 8);
      node.group.position.y = node.levelIndex * ARCH.FLOOR_H + node.currentLift;
      node.group.visible = isAbove ? node.currentLift < 1.35 : true;
      // Hide exterior facade wall of the active non-rooftop floor slightly? No — keep facade frame so it reads as real building!
      node.exterior.visible = true;
    });

    // Update room highlight overlays (subtle & honest)
    const activeDeptCode = state.selectedDepartmentId
      ? state.departments
          .find((d) => d.department_id === state.selectedDepartmentId)
          ?.department_code.toUpperCase() ?? null
      : null;

    floorBuild.roomPickMeshes.forEach((m) => {
      const rId = m.userData.roomId as string;
      const rDept = (m.userData.departmentCode as string | null)?.toUpperCase() ?? null;
      const isHovered = hoveredRoomId === rId;
      const isSelected = state.selectedRoomId === rId;
      const inSelectedDept = activeDeptCode !== null && rDept === activeDeptCode;

      const mat = m.material as THREE.MeshBasicMaterial;
      const targetOp = isSelected ? 0.24 : isHovered ? 0.16 : inSelectedDept ? 0.09 : 0.0;
      mat.opacity += (targetOp - mat.opacity) * Math.min(1, dt * 10);

      const border = floorBuild.roomBorders.get(rId);
      if (border) {
        const bMat = border.material as THREE.LineBasicMaterial;
        const targetBOp = isSelected ? 0.95 : isHovered ? 0.7 : inSelectedDept ? 0.45 : 0.0;
        bMat.opacity += (targetBOp - bMat.opacity) * Math.min(1, dt * 10);
      }
    });

    if (typeof document !== 'undefined' && document.hidden) {
      rafId = requestAnimationFrame(tick);
      return;
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  return {
    updateState: (next) => {
      const changedFocus =
        next.selectedFloor !== state.selectedFloor ||
        next.selectedDepartmentId !== state.selectedDepartmentId ||
        next.selectedRoomId !== state.selectedRoomId ||
        next.mode !== state.mode ||
        next.cutawayStyle !== state.cutawayStyle;
      state = next;
      syncDeptTrimColors();
      if (changedFocus) {
        autoSpinPaused = next.mode !== 'overview';
        computeCameraGoal(next);
      }
    },
    zoom: (delta) => {
      autoSpinPaused = true;
      targetDist = Math.max(4.4, Math.min(28.0, targetDist + delta));
    },
    resetCamera: () => {
      autoSpinPaused = false;
      computeCameraGoal(state);
    },
    dispose: () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      site.disposeExtras();
      floorBuild.slabMaterials.forEach((m) => m.dispose());
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else if (m) m.dispose();
        }
      });
      mats.dispose();
      renderer.dispose();
    },
  };
}
