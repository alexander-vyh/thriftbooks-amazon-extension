# Book Detour on Firefox Add-ons

## Name

Book Detour

## Summary

See same-edition ThriftBooks offers and search other bookstores and libraries from Amazon US book pages.

## Description

Book Detour uses the ISBN on supported Amazon US book pages to check ThriftBooks for the same edition and help you search other stores and libraries. The panel appears only when the add-on detects an ISBN.

Prices shown in the panel come from ThriftBooks only. Book Detour shows a verified same-edition item price and the condition when known. It labels other editions separately. Estimated shipping time and surcharges are shown separately when available; check ThriftBooks for the final cost.

If the add-on's background lookup returns without a verified same-edition offer, the ThriftBooks row links to an ISBN search. If the background lookup itself fails, the ThriftBooks row disappears, but the AbeBooks, Bookshop.org, and WorldCat links remain.

Select Search AbeBooks or Search Bookshop.org to search those stores by ISBN, or Find at a library to search WorldCat. These links open only when clicked and aren't affiliate links. Check the destination site for prices and availability.

ThriftBooks lookups run automatically and send the book's ISBN without cookies. Firefox discloses this as required Website content at installation. See the privacy policy for details and how to stop lookups.

## Developer Hub selections

- **Category:** Shopping.
- **Compatibility:** Desktop Firefox 142.0 and later; do not select Firefox for Android.
- **Privacy policy:** Check **This add-on has a privacy policy** and paste [PRIVACY.md](PRIVACY.md) as the policy text.
- **License:** GNU General Public License, version 3 or later (GPL-3.0-or-later). If the preset does not expressly allow later versions, use a custom license with the [grant in README.md](README.md#license) and the [GPL text](LICENSE); do not select a version-3-only license.

## Notes for Reviewers

No account or purchase is needed. The ZIP contains the readable runtime source; no bundling or transpilation is required. Use desktop Firefox 142 or later.

1. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select the submitted ZIP. Temporary installation doesn't show the normal install-time dialog. A normal fresh install shows the required Website content disclosure; there is no second prompt for individual lookups.
2. Open *Where the Crawdads Sing*: https://www.amazon.com/dp/0735219095. On the product page, look for the Book Detour panel near the purchase area. It should show ISBN 9780735219090 or the equivalent 0735219095. If there is a verified price, the main link should lead to the matching edition on ThriftBooks. Otherwise, it should open an ISBN search. Live prices and inventory can change, so there is no fixed expected price.
3. In the same tab, open *Clean Code*: https://www.amazon.com/dp/0132350882. Check that the panel reflects the new ISBN (9780132350884 or 0132350882), without retaining the previous offer. Any other-edition offer should be labeled separately and never used as the main price. If no same-edition offer can be verified, the main link should remain an ISBN search.
4. Select **Search AbeBooks**, **Search Bookshop.org**, or **Find at a library**. Each should open an ISBN search in a new tab. Bookshop.org uses the equivalent ISBN-13 for an ISBN-10. The add-on should not contact these sites before you click.
5. Open the Fire TV Stick listing: https://www.amazon.com/dp/B0BP9MDCQZ. No Book Detour panel should appear on this non-book page.
6. If Firefox exposes per-site controls, revoke ThriftBooks access but leave Amazon access enabled. Reload either book page. The search links should remain, with no automatic request or offer price. To inspect requests, use **Inspect** beside the add-on in `about:debugging` and record in its Network panel while loading the book page. With access granted, the lookup goes to `https://www.thriftbooks.com` and omits cookies.
