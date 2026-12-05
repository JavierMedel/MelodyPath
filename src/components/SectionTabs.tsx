import { Icon, type IconName } from './Icon';
import { Link } from './Link';

export interface SubTab {
  to: string;
  label: string;
  icon: IconName;
  active: boolean;
}

/**
 * Compact pill sub-navigation shared inside sections that house related views
 * (e.g. Home / Learning Path inside Learn; Practice Hub / Free Play inside Practice;
 * Overview / Settings / Credits inside Profile).
 */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly SubTab[] }) {
  return (
    <nav className="subnav-tabs" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} className="subnav-tab" aria-current={tab.active ? 'page' : undefined}>
          <Icon name={tab.icon} />
          <span>{tab.label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function LearnSectionTabs({ current }: { current: 'overview' | 'path' }) {
  return (
    <SectionTabs
      label="Learn views"
      tabs={[
        { to: '/', label: 'Home', icon: 'home', active: current === 'overview' },
        { to: '/learn', label: 'Learning Path', icon: 'compass', active: current === 'path' },
      ]}
    />
  );
}

export function PracticeSectionTabs({ current }: { current: 'sessions' | 'free-play' }) {
  return (
    <SectionTabs
      label="Practice views"
      tabs={[
        { to: '/practice', label: 'Practice Sessions', icon: 'play', active: current === 'sessions' },
        { to: '/free-play', label: 'Free Play', icon: 'piano', active: current === 'free-play' },
      ]}
    />
  );
}

export function ProfileSectionTabs({ current }: { current: 'overview' | 'settings' | 'credits' }) {
  return (
    <SectionTabs
      label="Profile views"
      tabs={[
        { to: '/progress', label: 'Progress & Achievements', icon: 'progress', active: current === 'overview' },
        { to: '/settings', label: 'Settings', icon: 'sliders', active: current === 'settings' },
        { to: '/credits', label: 'Credits', icon: 'info', active: current === 'credits' },
      ]}
    />
  );
}
