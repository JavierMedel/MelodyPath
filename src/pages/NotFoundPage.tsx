import { Icon } from '../components/Icon';
import { PageTitle } from '../components/ui';
import { Link } from '../components/Link';
import { useDocumentTitle } from '../lib/title';

const WHAT = {
  page: { title: 'Page not found', back: '/', backLabel: 'Go to Home' },
  lesson: { title: 'Lesson not found', back: '/learn', backLabel: 'See all lessons' },
  song: { title: 'Song not found', back: '/songs', backLabel: 'Browse the song library' },
} as const;

export function NotFoundPage({ what = 'page' }: { what?: keyof typeof WHAT }) {
  const info = WHAT[what];
  useDocumentTitle(info.title);
  return (
    <div className="page page-narrow">
      <div className="empty-state">
        <PageTitle>{info.title}</PageTitle>
        <p>This link does not lead anywhere in MelodyPath. It may be mistyped, or the item may have been renamed.</p>
        <Link to={info.back} className="btn btn-primary">
          {info.backLabel}
          <Icon name="arrowRight" />
        </Link>
      </div>
    </div>
  );
}
