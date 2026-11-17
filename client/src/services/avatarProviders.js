function isSafeMediaUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    return (
      url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export class LocalAvatarProvider {
  getMode() {
    return 'cached';
  }

  getSource() {
    return '';
  }
}

export class StreamingAvatarProvider {
  constructor(streamUrl) {
    if (!isSafeMediaUrl(streamUrl)) {
      throw new Error('The streaming avatar must use HTTPS.');
    }
    this.streamUrl = streamUrl;
  }

  getMode() {
    return 'live';
  }

  getSource() {
    return this.streamUrl;
  }
}

export function createAvatarProvider({ enabled, streamUrl }) {
  if (enabled && streamUrl) {
    try {
      return new StreamingAvatarProvider(streamUrl);
    } catch {
      return new LocalAvatarProvider();
    }
  }
  return new LocalAvatarProvider();
}
