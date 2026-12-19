# Evidence and feed setup

A workspace can run entirely from manual notes and CSV. All automated feeds need a current authorization. Private providers also need server credentials. A configuration badge means the expected settings are present. Check the actual run status and the retained records after syncing.

## Public GNOME Discourse topics

1. Open a private workspace as owner. Add GIMP or Shotwell to Watchlist, or use a workspace named for that app. In Sources, choose **Add source → GNOME Discourse (RSS)**.
2. Pick the product, check the [GNOME terms](https://discourse.gnome.org/tos) and [CC BY-SA 4.0 license](https://creativecommons.org/licenses/by-sa/4.0/), and confirm permission. Set a review date and a retention limit of at most 180 days. No API key is required. The server selects the fixed [GIMP](https://discourse.gnome.org/tag/gimp.rss) or [Shotwell](https://discourse.gnome.org/tag/shotwell.rss) feed for that product.
3. Sync and open Evidence. Compare the topic links and dates with the originals. Repeat a sync to check the duplicate count. A quiet feed may have no posts within the selected period. The scheduler revisits enabled feeds about daily.

Each snapshot contains up to 30 topics. Siftwake keeps the title and a short, filtered first-post excerpt as community feedback. It discards author fields, nested quotes, code, attachments and reply counts. Attribution links go to the original topic and its author. Excerpts are shortened and filtered under CC BY-SA 4.0. Review free text for personal details. Export stays disabled for briefs containing this material.

Posts can include technical questions from contributors. No store rating, language, market or product usage is inferred from membership. Unknown-market posts can provide context and lead to follow-up research. They cannot establish an in-market recommendation or a review trend. Unmatched topics go to manual review.

Each successful sync reconciles stable topic IDs. Edits replace older text. Topics that age out, disappear or roll off the feed are removed from the workspace. A malformed, mismatched or empty feed fails the run and keeps the previous snapshot subject to expiry. Pause excludes records from analysis. Disconnect removes the feed and its records.

## Import a file

Add the relevant products to Watchlist and check the manual policy in Sources first. A new private workspace starts with first-party internal research only. Confirm that the policy covers the intended use before importing licensed competitor material. Include a verified country when known. Only records matching the workspace market can support a test. Leave unknown countries blank and use those records as context. The import report counts the final state of distinct saved records, so repeated edits to an external ID count once in the market breakdown.

Use UTF-8 CSV with one header row, 1–500 records, no more than 4,000 characters of text per record and at most 3 MB per file. Wrap comma-containing or multiline fields in double quotes. The parser rejects duplicate and unknown headers. It skips individual invalid rows and returns a row number with the reason. Malformed quoting or header errors reject the whole file.

The following synthetic example belongs in the sample workspace only.

```csv
text,product,kind,date,externalId,country,language,version,rating,url,numerator,denominator
"I could edit a caption, but I did not know the next charge.",VidLash,interview,2026-12-15,study-a,US,en,,,,,
"Exported a revised clip within 24 hours",VidLash,event,2026-12-15,cohort-a,US,en,,,,4,7
```

| Column                 | Meaning                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| text, product          | Both required. Use the exact tracked product name.                                                                                                                       |
| kind                   | Required. Use review, support, interview, survey, event, release or social.                                                                                              |
| date                   | Required. Use YYYY-MM-DD for UTC midnight or an ISO timestamp with timezone. Future dates are rejected.                                                                  |
| externalId             | Stable opaque record key, 1–256 characters, unique per source. Reuse it to update the record. Never use an email or user handle.                                         |
| country, language      | Two or three letters for the market and a BCP 47 language tag. Leave unknown values blank.                                                                               |
| version, rating, url   | Optional product version, integer rating 1–5 and a public HTTPS link. Tracking parameters and fragments are removed.                                                     |
| numerator, denominator | Required for event rows only. Supply whole observed counts, a positive denominator and no rating. An interview describing a cancellation is a self-report, not an event. |

Remove names, contacts, addresses and other personal details before importing. The normalizer masks common email, phone, @handle, Reddit username, credential and link patterns in the text. It cannot identify every name, reference or secret. Product names, versions, IDs and public citation paths also need review. Never import access tokens, private URLs, travel documents or unlicensed third-party text.

## Authorize a credentialed feed

1. Confirm who owns the source, which regions and collection methods are permitted, and whether you may retain text and derived results, run inference locally, and show or export excerpts. Record the agreement reference, expiry and maximum retention in the workspace. Leave exports off unless expressly allowed. Enter a contract-specific stop date on or before the last permitted UTC day.
2. Choose a separate uppercase prefix for each feed, such as VL_APPLE. Set its environment variables on the server. Never use a public prefix, put secrets in the UI, or commit a populated environment file.
3. Bind that prefix to one workspace ID and one provider. For example, set VL_APPLE_WORKSPACE to the exact workspace ID and VL_APPLE_PROVIDER to apple. Choose that workspace, product and provider in Sources, then enter only VL_APPLE as the configuration key. Do not share a prefix across workspaces, products or agreements. Restart the app after changing environment settings.
4. Only declare a review feed complete if it is unfiltered and actually covers the agreed population. Leave this off for search, sampled feeds and partial imports. Pause collection on a permission change. For revocation, remove retained material and derived outputs, including prior external copies where required. Merely pausing a source does not delete its records.
5. Run an initial sync. Confirm the counts and market fields against the publisher console. Inspect partial runs, resolve every error, repeat the import, then test an edit, a removal and a repeated run with a non-sensitive fixture. Verify that a client without access cannot open the evidence. Do not use a feed until its deletion and retention behavior matches its agreement.

The following suffixes are added to the prefix. All sources require _WORKSPACE and _PROVIDER. The provider value is lowercase. Private keys must be PEM-encoded PKCS#8, with real line breaks or literal backslash-n separators.

### Apple App Store Connect

Set _PROVIDER=apple, _APP_ID (numeric Apple app ID), _ISSUER_ID, _KEY_ID and _PRIVATE_KEY. Use an authorized team key for the publisher's app. The connector signs a short-lived ES256 token and follows pages of up to 200 reviews in descending creation order. It rereads the retained window to reconcile changes. A previously retained ID missing after a successful complete scan is removed. Do not change the app ID on an existing source.

Apple reports storefront territories, not a verified customer residence or review language. Common three-letter territory codes are mapped to two letters. Other codes are retained as supplied. Confirm the match to your research market.

See Apple's [token guide](https://developer.apple.com/documentation/appstoreconnectapi/generating-tokens-for-api-requests) and [app reviews endpoint](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-apps-_id_-customerreviews).

### Google Play

Set _PROVIDER=play, _PACKAGE (for example com.example.video), _CLIENT_EMAIL and _PRIVATE_KEY. Authorize the service account in the publisher console for the specific app. The connector exchanges a signed RS256 assertion for a token limited to the Android Publisher API. It reads user comments in pages of 100 and excludes developer replies, account names and device details.

Play only returns recent production reviews created or modified in the preceding week. The date is the user comment's last modification time. A device language does not establish a country, so the market is left blank. Repeating the full week captures edits. Missing older IDs cannot establish deletion. Reconcile older removals separately under the publisher's policy. After a longer gap, use an authorized console export converted to the manual schema above. Keep historical backfills separate from live denominators to avoid counting overlap.

See Google's [service account exchange](https://developers.google.com/identity/protocols/oauth2/service-account), [reviews.list](https://developers.google.com/android-publisher/api-ref/rest/v3/reviews/list) and [lookback rules](https://developers.google.com/android-publisher/reply-to-reviews).

### Reddit

Set _PROVIDER=reddit, _CLIENT_ID, _CLIENT_SECRET, _QUERY, _USER_AGENT and _APPROVED=yes **only after written commercial approval covering this exact use**. Supply the descriptive user agent required by Reddit with a platform, unique app identifier, version and contact. The approval flag records an operator decision. It does not obtain permission.

The connector uses registered app-only OAuth and searches posts in descending creation order, with a two-day overlap on subsequent runs. It reads title and body, omits author metadata and excludes flagged adult posts. It does not collect comment trees. Each run rechecks retained post IDs through the info endpoint. Missing, removed and deleted posts are withdrawn. Search results are incomplete by nature. Never present their share as a population statistic. Use a narrower query if a search exceeds the page budget.

Confirm that the agreement permits this API, retention, local model processing and downstream use. Choose a retention and deletion schedule compatible with the contract and Reddit's deletion guidance. If an outage or failed check prevents timely reconciliation, stop using affected content and purge it as required.

See the [commercial terms](https://support.reddithelp.com/hc/en-us/articles/14945211791892-Developer-Platform-Accessing-Reddit-Data), [Data API Wiki](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki), [endpoint reference](https://www.reddit.com/dev/api) and [deletion obligation](https://support.reddithelp.com/hc/en-us/articles/26417433892756-Do-Reddit-s-data-licensees-have-to-stop-using-data-deleted-from-Reddit).

### Licensed HTTP feed

Set _PROVIDER=licensed, _URL (public HTTPS origin and path, without query parameters, fragments or credentials), and _TOKEN (bearer token). The provider or an authorized gateway must implement this contract. A generic vendor subscription does not mean its raw endpoint conforms or permits this use.

The connector requests GET on the configured path with ISO UTC since and until query parameters, limit=200, and an opaque cursor when following a page. The initial window is bounded by retention. Subsequent requests overlap the last successful check by up to 48 hours. The supplier should select by modification time and include tombstones for withdrawn IDs. Return the original observation time as date. Order updates oldest first so the newest correction wins. Use a stable snapshot across pages. A synthetic response follows.

```json
{
  "rows": [
    {
      "externalId": "review-471",
      "text": "I wanted to correct just the last caption.",
      "kind": "review",
      "date": "2026-12-17T04:30:00Z",
      "country": "US",
      "language": "en",
      "rating": 3
    }
  ],
  "deletedIds": ["review-312"],
  "next": null
}
```

Each page requires rows and deletedIds, even when empty. Return next as an opaque string or null. Rows use the CSV fields with mandatory externalId. The configured product is supplied automatically. An explicit mismatching product is rejected. Event counts cannot come from this channel. Deletion takes precedence over any row with the same ID in the batch. The cursor advances only after a successful sync. If a provider fails midway through a paginated run, confirmed withdrawals from pages already received are applied. New rows are discarded and the original cursor remains in place for a retry. A completed run with individual invalid rows can still import the valid rows and apply withdrawals, keeping the original cursor until a clean replay.

### Operational limits

Only server-defined public HTTPS endpoints on port 443 are supported. DNS checks and connection pinning restrict requests to public IPv4 addresses. Redirects are refused. Per feed, a scan allows 10 data pages, 30 total requests including retries, 45 seconds overall, 10 seconds per request and 2.5 MB per response. Transient failures receive up to two retries. A long provider cooldown stops the run. The workspace caps total retained evidence at 1,500 records. Reduce the window or split the research scope before relying on larger feeds.

The collector does not scrape maps or accept arbitrary user-supplied fetch URLs. The default Google Maps and Business Profile terms are unsuitable for this review warehouse. Recheck [Maps terms](https://cloud.google.com/maps-platform/terms) and [Business Profile policies](https://developers.google.com/my-business/content/policies) before considering a separate agreement.

Run `node --import tsx --test tests/collect.test.ts` for offline checks. These exercise signing, page traversal, revocation, deletion priority, validation and transport controls using synthetic credentials and mocked provider responses. Actual provider accounts and contract-specific permissions must be verified independently.
