// The remote's keys by handler name. The focused element, or any element above it, handles a key
// with on<Name>, like onBack or onPlayPause. Chrome 38 has no KeyboardEvent.key, so every key is
// listed by its code.
export const KEY_MAP = {
  Left: 37,
  Up: 38,
  Right: 39,
  Down: 40,
  Enter: 13,
  Back: [461, 27, 8, 'Escape'],
  Play: 415,
  Pause: 19,
  PlayPause: 179,
  Stop: 413,
  Rewind: 412,
  FastForward: 417,
  Red: 403,
  Green: 404,
  Yellow: 405,
  Blue: 406,
  Info: 457,
  Delete: 46,
  ChannelUp: 33,
  ChannelDown: 34,
  Menu: [93, 'ContextMenu'],
}
