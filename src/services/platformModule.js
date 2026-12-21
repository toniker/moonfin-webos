const loaders = {
  storage: () => import('@moonfin/platform-webos/storage'),
  video: () => import('@moonfin/platform-webos/video'),
  deviceProfile: () => import('@moonfin/platform-webos/deviceProfile'),
  deviceInfo: () => import('@moonfin/platform-webos/deviceInfo'),
  volume: () => import('@moonfin/platform-webos/volume'),
  countryCode: () => import('@moonfin/platform-webos/countryCode'),
}

export const resolvePlatformModule = (name) => {
  if (!Object.hasOwn(loaders, name)) return Promise.reject(new Error(`No platform module named ${name}`))
  return loaders[name]()
}
