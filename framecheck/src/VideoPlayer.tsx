import type { Ref } from 'react';

interface Props {
  videoRef: Ref<HTMLVideoElement>;
  src: string;
  poster?: string;
  onReady: (video: HTMLVideoElement) => void;
  onUpdate: (video: HTMLVideoElement) => void;
  onError: () => void;
  onToggle: () => void;
}

export default function VideoPlayer({ videoRef, src, poster, onReady, onUpdate, onError, onToggle }: Props) {
  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      playsInline
      preload="metadata"
      aria-label="Review video"
      onLoadedMetadata={(event) => onReady(event.currentTarget)}
      onCanPlay={(event) => onReady(event.currentTarget)}
      onDurationChange={(event) => onUpdate(event.currentTarget)}
      onTimeUpdate={(event) => onUpdate(event.currentTarget)}
      onPlay={(event) => onUpdate(event.currentTarget)}
      onPause={(event) => onUpdate(event.currentTarget)}
      onSeeking={(event) => onUpdate(event.currentTarget)}
      onSeeked={(event) => onReady(event.currentTarget)}
      onEnded={(event) => onUpdate(event.currentTarget)}
      onVolumeChange={(event) => onUpdate(event.currentTarget)}
      onRateChange={(event) => onUpdate(event.currentTarget)}
      onError={onError}
      onClick={onToggle}
    />
  );
}
