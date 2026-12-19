# Connect real data to Siftwake

Start in the intended private workspace. Keep sample data separate. The server already handles analysis, storage and scheduling. Those credentials are independent of review providers. Use the secure secret prompt or server-side environment settings for private values. Keep all access tokens, account JSON and signing keys out of Git, chat, sample files, the browser bundle and the landing site.

## Pick a source

| Research need | What to prepare | Current route |
| --- | --- | --- |
| Public creative app discussions | No credentials. Track GIMP or Shotwell and confirm the [GNOME terms](https://discourse.gnome.org/tos) in a private workspace. | [GNOME Discourse RSS](sources.md#public-gnome-discourse-topics) samples up to 30 topics per product. Use the excerpts as context in the studio. Country is unknown and exports stay disabled. |
| Competitor app reviews | Vendor name, target listings, countries and permitted uses. For a compatible licensed feed, supply its HTTPS endpoint and bearer token. | The [licensed feed contract](sources.md#licensed-http-feed) supports edits, removals and a cursor. An authorized CSV export is another option. |
| Candidate supplier for competing apps | [Appfigures Public Data](https://docs.appfigures.com/public-data-access) access with permission for the intended research and a [personal access token](https://docs.appfigures.com/api/authentication/personal-access-tokens). | Requires a vendor-specific adapter or compatible gateway. Confirm the agreement covers use in client reports before sharing. No subscription is needed to try Siftwake. |
| Your iOS app | Numeric app ID, issuer ID, key ID and the private .p8 file from an authorized [App Store Connect team key](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api). | Native connector for [publisher reviews](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-apps-_id_-customerreviews). |
| Your Android app | Package name and a Play Console service account authorized for that app. The connector needs only the client_email and private_key fields of its JSON key. | Native connector for [recent written Play reviews](https://developers.google.com/android-publisher/reply-to-reviews). Backfill older feedback from authorized exports. |
| Reddit discussions | [Commercial approval](https://support.reddithelp.com/hc/en-us/articles/14945211791892-Developer-Platform-Accessing-Reddit-Data) for this workflow, OAuth client ID and secret, contact handle, and terms to search for. | The connector handles post titles and bodies. Comment threads are outside its scope. |
| Google Maps reviews | A separately licensed dataset permitting retention and analysis. | Direct Maps collection is disabled. A Places API key alone does not authorize a review warehouse. See the [Google Maps terms](https://cloud.google.com/maps-platform/terms). |
| Interviews, support tickets, surveys or observed events | Redacted, authorized CSV or manual records. Include the numerator and denominator for first-party event counts. | Available now. No API key needed. |

## First sync

Provide product names, store links, markets and a research question. Record the authorization reference, retention limit, expiry, and whether export is allowed. Follow the [setup instructions](sources.md). The operator maps an isolated server prefix to the workspace and product. Verify a first import, compare a sample with the provider, test a repeat without duplicates and confirm that removals propagate before enabling recurring use.
