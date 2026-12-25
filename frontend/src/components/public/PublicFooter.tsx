import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { clientEnv } from '../../config/env';
import { BrandLogo } from './BrandLogo';

export function PublicFooter() {
  return (
    <footer className="mt-auto bg-[#101C2C] text-[#DCE5EC]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-10">
        <div className="grid gap-10 border-b border-white/10 pb-10 md:grid-cols-4">
          <div className="md:col-span-1">
            <BrandLogo variant="dark" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#B6C6D4]">
              One connected emergency-response coordination platform — from the first alert to
              auditable hospital handover.
            </p>
          </div>

          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-[#23C7B7] uppercase">
              Solutions
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
              <li><Link to="/intake" className="no-underline hover:text-white">Emergency Intake</Link></li>
              <li><a href="/#ambulance-coordination" className="no-underline hover:text-white">Ambulance Coordination</a></li>
              <li><a href="/#hospital-coordination" className="no-underline hover:text-white">Hospital Coordination</a></li>
              <li><a href="/#trustnet" className="no-underline hover:text-white">TRUSTNET Evidence</a></li>
              <li><a href="/#mission-visibility" className="no-underline hover:text-white">Mission Visibility</a></li>
            </ul>
          </div>

          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-[#23C7B7] uppercase">
              Workspaces
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
              <li><Link to="/patient" className="no-underline hover:text-white">Patients</Link></li>
              <li><Link to="/dispatcher" className="no-underline hover:text-white">Dispatchers</Link></li>
              <li><Link to="/ambulance" className="no-underline hover:text-white">Ambulance Crews</Link></li>
              <li><Link to="/hospital" className="no-underline hover:text-white">Hospitals</Link></li>
              <li><Link to="/clinician" className="no-underline hover:text-white">Clinicians</Link></li>
              <li><Link to="/admin" className="no-underline hover:text-white">Administrators</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="font-mono text-[11px] font-semibold tracking-wider text-[#23C7B7] uppercase">
              Platform
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
              <li><Link to="/login" className="no-underline hover:text-white">Sign In</Link></li>
              <li><Link to="/family-status" className="no-underline hover:text-white">Family Status</Link></li>
              <li><Link to="/style-guide" className="no-underline hover:text-white">Design System</Link></li>
              <li><a href="/#system-status" className="no-underline hover:text-white">Platform Health</a></li>
            </ul>

            <p className="mt-5 flex items-start gap-2 rounded-[10px] border border-amber-400/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Synthetic prototype only. Call official emergency services (<strong>112</strong> /{' '}
                <strong>108</strong>) in real emergencies.
              </span>
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2 text-xs text-[#9FB1C2] sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Lifeline Grid Prototype · No live clinical dispatch or government affiliation implied.</span>
          <span className="font-mono">
            mode:{clientEnv.appMode} · region:{clientEnv.defaultCityCode}
          </span>
        </div>
      </div>
    </footer>
  );
}
