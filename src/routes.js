// Every route the app has. keepAlive keeps the page alive under the pages opened over it, so Back
// lands on the same row and card, and inHistory false lets the next page replace it. Pages that
// aren't needed at boot load lazily.
import { lazy } from 'solid-js'
import { defineRoutes } from './app/router.js'
import Startup from './pages/Startup.jsx'
import Home from './pages/Home.jsx'

// Details and its styles were a fifth of the code webOS compiled before its first frame, and a
// signed-in launch seldom shows sign-in, the PIN gate or the setup wizard, so they load lazily too.
// App's Quick Look draws this same Details, and App loads it in the background once Home has shown.
export const Details = lazy(() => import('./pages/Details/Details.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const PinGate = lazy(() => import('./pages/Shell/PinGate.jsx'))
const SetupWizard = lazy(() => import('./pages/Shell/SetupWizard.jsx'))

const Trailer = lazy(() => import('./pages/Details/Trailer.jsx'))
const Library = lazy(() => import('./pages/Library/Library.jsx'))
const GenreBrowse = lazy(() => import('./pages/Library/GenreBrowse.jsx'))
const Genres = lazy(() => import('./pages/Library/Genres.jsx'))
const Favorites = lazy(() => import('./pages/Library/Favorites.jsx'))
const Search = lazy(() => import('./pages/Search/Search.jsx'))
const Player = lazy(() => import('./pages/Player/Player.jsx'))
const SeerrDiscover = lazy(() => import('./pages/Seerr/Discover.jsx'))
const SeerrRequests = lazy(() => import('./pages/Seerr/Requests.jsx'))
const SeerrBrowse = lazy(() => import('./pages/Seerr/Browse.jsx'))
const LiveTV = lazy(() => import('./pages/LiveTV/LiveTV.jsx'))
const Recordings = lazy(() => import('./pages/LiveTV/Recordings.jsx'))
const Calendar = lazy(() => import('./pages/Media/Calendar.jsx'))
const CalendarMonth = lazy(() => import('./pages/Media/CalendarMonth.jsx'))
const Settings = lazy(() => import('./pages/Settings/Settings.jsx'))

defineRoutes([
  { path: '/', component: Startup, inHistory: false },
  { path: '/login', component: Login, inHistory: false },
  { path: '/pin', component: PinGate, inHistory: false },
  { path: '/setup', component: SetupWizard, inHistory: false },
  { path: '/home', component: Home, keepAlive: true },
  { path: '/details/:id', component: Details, keepAlive: true },
  { path: '/person/:id', component: Details, keepAlive: true },
  { path: '/trailer/:id', component: Trailer },
  { path: '/library/:id', component: Library, keepAlive: true },
  { path: '/genre/:libraryId/:genreId', component: Library, keepAlive: true },
  { path: '/genrebrowse/:id', component: GenreBrowse, keepAlive: true },
  { path: '/genres', component: Genres, keepAlive: true },
  { path: '/genres/:id', component: Genres, keepAlive: true },
  { path: '/favorites', component: Favorites, keepAlive: true },
  // Search isn't kept alive, so Back from a result lands on a fresh one.
  { path: '/search', component: Search },
  { path: '/seerr', component: SeerrDiscover, keepAlive: true },
  { path: '/seerr/requests', component: SeerrRequests, keepAlive: true },
  // A title, person or collection only Seerr knows opens on Details.
  { path: '/seerr/item/:mediatype/:id', component: Details, keepAlive: true },
  { path: '/seerr/browse/:kind/:mediatype/:itemid', component: SeerrBrowse, keepAlive: true },
  { path: '/settings', component: Settings },
  { path: '/player/:id', component: Player },
  { path: '/livetv', component: LiveTV, keepAlive: true },
  { path: '/recordings', component: Recordings, keepAlive: true },
  { path: '/calendar/month', component: CalendarMonth, keepAlive: true },
  { path: '/calendar', component: Calendar, keepAlive: true },
])
