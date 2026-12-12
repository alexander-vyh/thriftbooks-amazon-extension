# Firefox Add-ons Listing — 0.2.5

## Name

ThriftBooks Link on Amazon

## Summary

Find ThriftBooks offers for the same book edition while browsing Amazon US, with an ISBN search link when a price can't be verified.

## Description

Shopping for a book on Amazon US? ThriftBooks Link on Amazon looks up the edition by ISBN and adds a ThriftBooks panel to compatible book pages.

When it finds an available copy it can verify for that ISBN, the add-on shows the item price and condition when known. Other editions are labeled separately, so their prices are not mistaken for the edition you're viewing. Shipping estimates or surcharges are shown separately when available; check ThriftBooks for the final price.

If a price for the same edition can't be verified, the main link opens a ThriftBooks search for the ISBN instead. If there is no detectable ISBN, the add-on does not add a panel.

Lookups are automatic: the add-on sends the book's ISBN to ThriftBooks without cookies. Firefox discloses this as required Website content at installation. See the privacy policy for details and how to stop lookups.

## Developer Hub selections

- **Category:** Shopping.
- **Compatibility:** Desktop Firefox 142.0 and later; do not select Firefox for Android.
- **Privacy policy:** Check **This add-on has a privacy policy** and paste [PRIVACY.md](PRIVACY.md) as the policy text.
- **License:** GNU General Public License, version 3 or later (GPL-3.0-or-later). If the preset does not expressly allow later versions, use a custom license with the [grant in README.md](README.md#license) and the [GPL text](LICENSE); do not select a version-3-only license.

## Notes for Reviewers

No account or purchase is needed. The ZIP contains the readable runtime source; no bundling or transpilation is required. Use desktop Firefox 142 or later.

1. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select the submitted ZIP. Temporary installation doesn't show the normal install-time dialog. A normal fresh install shows the required Website content disclosure; there is no second prompt for individual lookups.
2. Open *Where the Crawdads Sing*: https://www.amazon.com/dp/0735219095. On the product page, look for the ThriftBooks panel near the purchase area. It should show ISBN 9780735219090 or the equivalent 0735219095. If there is a verified price, the main link should lead to the matching edition on ThriftBooks. Otherwise, it should open an ISBN search. Live prices and inventory can change, so there is no fixed expected price.
3. In the same tab, open *Clean Code*: https://www.amazon.com/dp/0132350882. Check that the panel reflects the new ISBN (9780132350884 or 0132350882), without retaining the previous offer. Any other-edition offer should be labeled separately and never used as the main price. If no same-edition offer can be verified, the main link should remain an ISBN search.
4. Open the Fire TV Stick listing: https://www.amazon.com/dp/B0BP9MDCQZ. No ThriftBooks panel should appear on this non-book page.
5. If Firefox exposes per-site controls, revoke ThriftBooks access but leave Amazon access enabled. Reload either book page. The ISBN search link should remain, with no automatic request or offer price. To inspect requests, use **Inspect** beside the add-on in `about:debugging` and record in its Network panel while loading the book page. With access granted, the lookup goes to `https://www.thriftbooks.com` and omits cookies.
