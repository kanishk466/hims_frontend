import { http, HttpResponse } from 'msw'
import { url } from './common.js'

/** Messaging (22-Dec): the top-bar bell asks for the unread count on every screen; nothing is unread in the mock. */
export const messagingHandlers = [http.get(url('/messages/unread-count'), () => HttpResponse.json({ unread: 0 })), http.get(url('/messages/inbox'), () => HttpResponse.json([]))]
