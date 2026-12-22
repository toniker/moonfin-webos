import {resolvePlatformModule} from './platformModule';

let impl;
let loadPromise = null;

const loadImpl = () => {
	if (impl) return Promise.resolve(impl);
	if (loadPromise) return loadPromise;
	loadPromise = resolvePlatformModule('video').then((loaded) => {
		impl = loaded;
		return impl;
	});
	return loadPromise;
};

loadImpl();

export const initVideo = () => loadImpl();

export const getPlayMethod = (...args) => impl.getPlayMethod(...args);
export const getMimeType = (...args) => impl.getMimeType(...args);
export const canRenderEmbeddedPgsInBand = (...args) => impl.canRenderEmbeddedPgsInBand(...args);
export const isAudioStreamPlayable = (...args) => impl.isAudioStreamPlayable(...args);
export const isVideoAudioPlayable = (...args) => (impl.isVideoAudioPlayable || impl.isAudioStreamPlayable)(...args);
export const registerAppStateObserver = (...args) => impl.registerAppStateObserver(...args);
export const keepScreenOn = (...args) => impl.keepScreenOn(...args);
export const cleanupVideoElement = (...args) => impl.cleanupVideoElement(...args);
export const setupVisibilityHandler = (...args) => impl.setupVisibilityHandler(...args);
export const waitForDecoderRelease = (...args) => impl.waitForDecoderRelease(...args);
export const getSharedVideoElement = (...args) => impl.getSharedVideoElement(...args);
// Only webOS has a service bridge to bring up before the player can use it.
export const initPlayerPlatform = () => (impl.initLunaAPI ? impl.initLunaAPI() : Promise.resolve(false));

// Asked for before the platform module has loaded, so a caller that tears down first is
// caught by the flag rather than by a remover for a handler that never went on.
export const setupPlatformLifecycle = (onRelaunch) => {
	let remove;
	let cancelled = false;

	loadImpl().then((loaded) => {
		if (cancelled) return;
		remove = loaded.setupWebOSLifecycle?.(onRelaunch);
	}).catch(() => {});

	return () => {
		cancelled = true;
		remove?.();
	};
};
