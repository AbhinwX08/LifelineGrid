import { useEffect, useRef, useState } from 'react';
import type { HospitalDepartmentCapacity } from '../../services/hospital-ops.service';
import type { HospitalFloorId } from './hospitalFloorConfig';
import {
  mountHospitalScene,
  type Hospital3DCutawayStyle,
  type Hospital3DMode,
  type HospitalSceneHandle,
  type HoverRoomInfo,
} from './hospital-3d/sceneController';

interface Hospital3DSceneProps {
  selectedFloor: HospitalFloorId | null;
  selectedDepartmentId: string | null;
  selectedRoomId: string | null;
  mode: Hospital3DMode;
  cutawayStyle: Hospital3DCutawayStyle;
  departments: HospitalDepartmentCapacity[];
  zoomSignal: { seq: number; delta: number };
  resetSignal: number;
  onSelectFloor: (floor: HospitalFloorId) => void;
  onSelectDepartment: (deptId: string) => void;
  onSelectRoom: (roomId: string, floorId: HospitalFloorId, departmentCode: string | null) => void;
}

export function Hospital3DScene({
  selectedFloor,
  selectedDepartmentId,
  selectedRoomId,
  mode,
  cutawayStyle,
  departments,
  zoomSignal,
  resetSignal,
  onSelectFloor,
  onSelectDepartment,
  onSelectRoom,
}: Hospital3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HospitalSceneHandle | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<HoverRoomInfo | null>(null);

  const cbRef = useRef({ onSelectFloor, onSelectDepartment, onSelectRoom });
  cbRef.current = { onSelectFloor, onSelectDepartment, onSelectRoom };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handle = mountHospitalScene(
      container,
      {
        selectedFloor,
        selectedDepartmentId,
        selectedRoomId,
        mode,
        cutawayStyle,
        departments,
      },
      {
        onSelectFloor: (f) => cbRef.current.onSelectFloor(f),
        onSelectDepartment: (d) => cbRef.current.onSelectDepartment(d),
        onSelectRoom: (r, f, dc) => cbRef.current.onSelectRoom(r, f, dc),
        onHoverRoom: setHoverInfo,
        onWebglError: () => setWebglError(true),
      }
    );
    handleRef.current = handle;

    return () => {
      handle.dispose();
      handleRef.current = null;
    };
    // Mount scene once; live props flow through updateState() without tearing down WebGL!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handleRef.current?.updateState({
      selectedFloor,
      selectedDepartmentId,
      selectedRoomId,
      mode,
      cutawayStyle,
      departments,
    });
  }, [selectedFloor, selectedDepartmentId, selectedRoomId, mode, cutawayStyle, departments]);

  useEffect(() => {
    if (zoomSignal.seq === 0) return;
    handleRef.current?.zoom(zoomSignal.delta);
  }, [zoomSignal]);

  useEffect(() => {
    if (resetSignal === 0) return;
    handleRef.current?.resetCamera();
  }, [resetSignal]);

  if (webglError) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center p-6 text-center text-xs text-[#96b3c4]">
        <p className="font-bold text-[#eaf7fc]">3D WebGL unavailable on this device</p>
        <p className="mt-1 max-w-sm">
          Use the floor selector, department chips, and room controls to inspect illustrative layouts and real reported capacity.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full min-h-[460px]">
      <div
        ref={mountRef}
        className="h-full w-full min-h-[460px]"
        role="img"
        aria-label="Interactive multi-floor 3D hospital architectural model"
      />
      {hoverInfo ? (
        <div
          className="pointer-events-none absolute z-20 max-w-[210px] rounded-xl border border-[#27e8f2]/45 bg-[#051828]/92 px-2.5 py-1.5 shadow-xl backdrop-blur-md"
          style={{
            left: Math.min(hoverInfo.x + 14, 560),
            top: Math.max(12, hoverInfo.y - 48),
          }}
        >
          <p className="truncate text-[11px] font-bold text-[#eaf7fc]">{hoverInfo.roomName}</p>
          <p className="truncate font-mono text-[9px] text-[#7ef2f7]">
            {hoverInfo.roomType}
            {hoverInfo.departmentCode ? ` · ${hoverInfo.departmentCode}` : ''}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default Hospital3DScene;
