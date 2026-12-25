import { notifications } from '@mantine/notifications'

/**
 * Opens a new tab for something that is only ready after a server call (a file, a print view).
 *
 * Browsers allow a new tab only during the click itself; one opened after `await` is treated as
 * a pop-up and blocked when the server is slow. So the tab is opened (blank) on the click and
 * pointed at the address once it is known. If the call fails, the blank tab is closed again.
 */
export async function openInNewTab(getUrl: () => Promise<string>): Promise<void> {
  const tab = window.open('', '_blank')
  try {
    const url = await getUrl()
    if (tab) tab.location.href = url
    else if (!window.open(url, '_blank')) {
      notifications.show({ color: 'orange', title: 'Pop-up blocked', message: 'Allow pop-ups for this site in the browser, then try again.' })
    }
  } catch (e) {
    tab?.close()
    throw e
  }
}

/** A downloaded file shown in a new tab (see openInNewTab). The address is freed after a minute. */
export function openBlobInNewTab(getBlob: () => Promise<Blob>): Promise<void> {
  return openInNewTab(async () => {
    const url = URL.createObjectURL(await getBlob())
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return url
  })
}
