import { describe, expect, it } from 'vitest';
import { createInMemoryPGliteClient } from '../src/config/database.js';
import { runMigrations } from '../src/db/migrations.js';
import { runSeeds } from '../src/db/seed.js';
import { seedScale10xDataset } from '../src/db/seed-scale10x-dataset.js';

describe('10x Synthetic Dataset Scale-Up (DEMO_DATASET_PROFILE=scale10x)', () => {
  it('expands patients & clinicians 10x, stays strictly idempotent, and preserves all relational invariants', async () => {
    const prevProfile = process.env['DEMO_DATASET_PROFILE'];
    process.env['DEMO_DATASET_PROFILE'] = 'scale10x';
    const db = createInMemoryPGliteClient();

    try {
      await runMigrations(db);
      const t1 = Date.now();
      await runSeeds(db);
      const run1Ms = Date.now() - t1;

      const queryCounts = async () =>
        (
          await db.query<Record<string, number>>(`
            SELECT
              (SELECT COUNT(*)::int FROM patient_profiles) AS patients,
              (SELECT COUNT(*)::int FROM emergency_contacts) AS contacts,
              (SELECT COUNT(*)::int FROM clinician_profiles) AS clinicians,
              (SELECT COUNT(*)::int FROM hospitals) AS hospitals,
              (SELECT COUNT(*)::int FROM ambulances) AS ambulances,
              (SELECT COUNT(*)::int FROM ambulance_crews) AS crews,
              (SELECT COUNT(*)::int FROM emergency_requests) AS requests,
              (SELECT COUNT(*)::int FROM emergency_assessments) AS assessments,
              (SELECT COUNT(*)::int FROM care_missions) AS missions,
              (SELECT COUNT(*)::int FROM mission_notes) AS notes,
              (SELECT COUNT(*)::int FROM mission_events) AS events,
              (SELECT COUNT(*)::int FROM patient_vitals_observations) AS vitals,
              (SELECT COUNT(*)::int FROM referral_requests) AS referrals,
              (SELECT COUNT(*)::int FROM referral_packets) AS packets,
              (SELECT COUNT(*)::int FROM referral_packet_versions) AS pkt_vers,
              (SELECT COUNT(*)::int FROM facility_capacity_records) AS cap_records,
              (SELECT COUNT(*)::int FROM notification_records) AS notifs,
              (SELECT COUNT(*)::int FROM audit_events) AS audits
          `)
        ).rows[0]!;

      const c1 = await queryCounts();
      expect(c1['patients']).toBe(200);
      expect(c1['clinicians']).toBe(180);
      expect(c1['hospitals']).toBe(18);
      expect(c1['ambulances']).toBe(72);
      expect(c1['vitals']).toBe(1080);

      // Run additive scale10x a SECOND time directly — must remain strictly idempotent with zero duplicates
      const t2 = Date.now();
      await db.withTransaction((tx) => seedScale10xDataset(tx));
      const run2Ms = Date.now() - t2;
      const c2 = await queryCounts();
      expect(c2).toEqual(c1);

      // Verify zero duplicate roles/memberships, zero missing staff org bindings, zero packet mismatches
      const integrity = (
        await db.query<Record<string, number>>(`
          SELECT
            (SELECT COUNT(*)::int FROM (SELECT user_id, role_id, organization_id FROM user_roles GROUP BY 1,2,3 HAVING COUNT(*)>1) d) AS user_roles_dupes,
            (SELECT COUNT(*)::int FROM (SELECT organization_id, user_id FROM organization_memberships GROUP BY 1,2 HAVING COUNT(*)>1) d) AS org_mem_dupes,
            (SELECT COUNT(*)::int FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code IN ('DISPATCHER','AMBULANCE_CREW','HOSPITAL','CLINICIAN') AND ur.organization_id IS NULL) AS staff_missing_org_id,
            (SELECT COUNT(*)::int FROM referral_packets rp WHERE rp.latest_version_number <> COALESCE((SELECT MAX(v.version_number) FROM referral_packet_versions v WHERE v.referral_packet_id = rp.id), 0)) AS rpkt_mismatch,
            (SELECT COUNT(*)::int FROM facility_capacity_records WHERE available_beds > total_beds) AS bad_capacity
        `)
      ).rows[0]!;
      expect(integrity).toEqual({
        user_roles_dupes: 0,
        org_mem_dupes: 0,
        staff_missing_org_id: 0,
        rpkt_mismatch: 0,
        bad_capacity: 0,
      });

      console.info(JSON.stringify({ run1Ms, run2Ms, counts: c1 }));
    } finally {
      if (prevProfile === undefined) {
        delete process.env['DEMO_DATASET_PROFILE'];
      } else {
        process.env['DEMO_DATASET_PROFILE'] = prevProfile;
      }
      await db.close();
    }
  }, 60000);
});
