import { getServerUrl } from '../../../services/jellyfinApi.js'

export const serverOf = (item) => (item && item._serverUrl) || getServerUrl()
export const inScale = (score, max) => (score > 0 && score <= max ? score : null)
