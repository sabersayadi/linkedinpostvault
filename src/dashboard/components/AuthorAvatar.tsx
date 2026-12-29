import type { Author } from '../../lib/types';
import { avatarGradient, initials } from '../../lib/utils';

interface AuthorAvatarProps {
  author: Pick<Author, 'name' | 'avatarDataUrl'>;
  size: number;
  className?: string;
}

/** Cached local author photo when available, otherwise an initials avatar. */
export function AuthorAvatar({ author, size, className }: AuthorAvatarProps) {
  const classes = ['avatar', className].filter(Boolean).join(' ');
  const photo = author.avatarDataUrl;
  if (photo) {
    return (
      <img
        className={`${classes} avatar-photo`}
        src={photo}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={classes}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.33)), background: avatarGradient(author.name) }}
    >
      {initials(author.name)}
    </span>
  );
}
