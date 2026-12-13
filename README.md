# Book Detour

See same-edition ThriftBooks offers and search other bookstores and libraries from Amazon US book pages. Book Detour uses the ISBN on compatible book pages to find ThriftBooks offers and open searches on AbeBooks, Bookshop.org, and WorldCat.

## Features

- **Smart ISBN detection**: Extracts ISBN-10 or ISBN-13 from Amazon product pages via JSON-LD and DOM parsing
- **Same-edition offers**: Shows the lowest-priced available ThriftBooks copy it can verify for the detected ISBN, with its condition and a direct link when available
- **Separate alternatives**: Labels other ThriftBooks editions separately, so their price never looks like the price for the Amazon edition
- **Shipping clarity**: Shows an estimated shipping time or surcharge when ThriftBooks provides one, without guessing the total
- **More bookstores**: Opens ISBN searches on AbeBooks and Bookshop.org when clicked, without checking their prices or stock in the background
- **Find at a library**: Opens an ISBN search in WorldCat when clicked, without checking library availability in the background
- **Amazon US only**: Looks for ISBNs on `www.amazon.com` book pages.

The separate Chrome development build is not part of the Firefox release.

## Installation

### Firefox

[Add Book Detour to Firefox](https://addons.mozilla.org/en-US/firefox/addon/thriftbooks-link-on-amazon/) from Firefox Add-ons. Requires desktop Firefox 142 or later.

### Firefox (Temporary Add-on)

1. Open `about:debugging#/runtime/this-firefox` in desktop Firefox 142 or later.
2. Choose **Load Temporary Add-on…** and select the repository's `manifest.json` or the [packaged Firefox ZIP](PACKAGING.md).
3. Open or refresh an Amazon US book page with an ISBN. The temporary add-on is removed when Firefox restarts.

### Chrome (Development Only)

Use the [separate Chrome manifest and unpacked setup](TESTING.md#chrome-development-only). Do not load the Firefox package into Chrome.

## How Offers Work

The extension sends the detected ISBN to ThriftBooks. It reads available copies from the retailer's structured data and checks the ISBN on each offer, rather than looking for a price near the ISBN in the page text. If ThriftBooks first shows a recommended edition, the extension checks the requested edition directly before giving up on a match.

- **Same edition** shows a verified ThriftBooks item price, the condition when known, and a direct offer link when available.
- **Other edition** is labeled separately and never supplies the same-edition price.
- **Shipping** is not included in the shown item price. If ThriftBooks provides an estimated shipping time or surcharge, the extension labels it separately. Check ThriftBooks for the final cost.
- **No verified offer**: If the add-on's background lookup returns without a verified same-edition offer, the ThriftBooks row links to an ISBN search. If the background lookup itself fails, the ThriftBooks row disappears, but the AbeBooks, Bookshop.org, and WorldCat links remain.

ThriftBooks requests share an eight-second timeout and omit cookies.

AbeBooks and Bookshop.org are direct ISBN searches, not affiliate links. Book Detour leaves their prices and stock on the retailers' own sites instead of joining an affiliate program or scraping listings. Neither store is contacted until you click its link.

Firefox shows the required **Website content** disclosure when you install the add-on. ThriftBooks lookups happen automatically; there is no per-lookup prompt. See the [privacy policy](PRIVACY.md) for what is sent and how to stop automatic lookups.

## Development and Testing

- `content_script.js` detects the ISBN and displays the offer or search link on Amazon.
- `background.js` checks ThriftBooks access, fetches and verifies offers, and matches equivalent ISBN-10 and ISBN-13 identifiers.
- `ui/injected.css` styles the panel.

The JavaScript and CSS run as shipped without a bundling step. See [Testing](TESTING.md) for live-page and fixture checks, and [Packaging](PACKAGING.md) for the Firefox submission checklist.

## License

Copyright © 2026 the Book Detour contributors.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version (GPL-3.0-or-later).

See [LICENSE](LICENSE) for the license text.

## Contributing

Contributions welcome. See the [testing guide](TESTING.md) for the Firefox and Chrome development setups.

## Support

For issues or feature requests, please open an issue on GitHub.
