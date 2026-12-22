
// Servers don't agree on how to spell the collection type, so it's lowercased first.
export const isLiveTvLibrary = (library) =>
	String(library?.CollectionType || '').toLowerCase() === 'livetv';


export const librariesForNav = (libraries) => (libraries || []).filter((library) => !isLiveTvLibrary(library));
