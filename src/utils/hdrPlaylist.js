// Jellyfin can advertise SDR encodes alongside the original HEVC picture, even
// at identical bandwidth. webOS may choose SDR from that master playlist.
export const hdrPlaylist = async (master, video, maxBitrate) => {
	if (!/\/master\.m3u8\?/i.test(master) || video?.Codec !== 'hevc' ||
		!['HDR10', 'HDR10Plus', 'DOVIWithHDR10', 'DOVIWithHDR10Plus'].includes(video.VideoRangeType)) return master;

	try {
		const url = new URL(master);
		const reasons = url.searchParams.get('TranscodeReasons')?.split(',');
		if (!reasons?.length || !reasons.every((reason) => reason.startsWith('Audio'))) return master;
		const response = await fetch(url.href, {signal: AbortSignal.timeout(2000), redirect: 'error'});
		if (!response.ok) return master;
		const lines = (await response.text()).split(/\r?\n/);
		for (let i = 0; i < lines.length - 1; i++) {
			const info = lines[i];
			if (!info.startsWith('#EXT-X-STREAM-INF:') || !/[:,]VIDEO-RANGE=PQ(?:,|$)/.test(info) ||
				!/[:,]CODECS="(?:hvc1|hev1|dvh1|dvhe)\./.test(info) || /[:,](AUDIO|SUBTITLES)=/.test(info)) continue;
			const bandwidth = Number(info.match(/[:,]BANDWIDTH=(\d+)/)?.[1]);
			if (!bandwidth || bandwidth > maxBitrate || !info.split(',').includes(`RESOLUTION=${video.Width}x${video.Height}`)) continue;
			const variant = new URL(lines[i + 1].trim(), url);
			if (variant.origin === url.origin && variant.pathname === url.pathname.replace(/master\.m3u8$/i, 'main.m3u8') &&
				!/[?&]AllowVideoStreamCopy=false/i.test(variant.search)) return variant.href;
		}
	} catch {
		// Native HLS can still load the master if the browser fetch failed.
	}
	return master;
};
