import { store, useAppState } from '../state/store';
import { Icon } from './Icon';

interface FavouriteButtonProps {
  songId: string;
  songTitle: string;
  /** Show "Favourite" next to the star (song detail) instead of an icon-only button (library cards). */
  withText?: boolean;
}

export function FavouriteButton({ songId, songTitle, withText = false }: FavouriteButtonProps) {
  const { progress } = useAppState();
  const on = progress.favourites.includes(songId);
  return (
    <button
      type="button"
      className={`btn btn-ghost fav-btn${withText ? '' : ' btn-icon'}${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={withText ? undefined : `Favourite: ${songTitle}`}
      title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={() => store.toggleFavourite(songId)}
    >
      <Icon name={on ? 'starFilled' : 'star'} />
      {withText ? 'Favourite' : null}
    </button>
  );
}
