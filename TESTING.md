# Testing Guide

## Firefox 142+ (Desktop)

Build the Firefox ZIP using the [packaging guide](PACKAGING.md), then load it from `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…**. Run the [reviewer steps](AMO-LISTING.md#notes-for-reviewers) on the ZIP. The same page checks work with the repository's `manifest.json` during development.

Temporary installation does not show the normal install-time disclosure. To check the actual prompt, follow [Mozilla's permission test procedure](https://extensionworkshop.com/documentation/develop/test-permission-requests/#permission-requests-for-extension-installation) in a dedicated test profile, or check a fresh install of the signed build when available. Firefox should disclose required **Website content** at installation, and an Amazon book-page lookup should not display a second prompt.

## Chrome (Development Only)

From the repository root, stage the Chrome manifest and its runtime files in a separate directory:

```sh
chrome_dir=$(mktemp -d)
mkdir "$chrome_dir/ui"
cp manifest.chrome.json "$chrome_dir/manifest.json"
cp background.js content_script.js "$chrome_dir/"
cp ui/injected.css "$chrome_dir/ui/"
printf '%s\n' "$chrome_dir"
```

Open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select the printed directory. This is a development setup, not a Chrome release artifact.

## Automated Checks

Run `node --test tests/*.test.*` to exercise offer matching, display, and the Firefox submission checks. These tests do not upload anything to Mozilla.

## Debugging

- **Firefox background:** Go to `about:debugging#/runtime/this-firefox` and select **Inspect** next to the add-on. Use the Network panel to check lookup requests while opening or refreshing a book page.
- **Chrome background:** Open `chrome://extensions/` and select **service worker** for the unpacked add-on.
- **Amazon page:** Refresh the page after installing or reloading the add-on and confirm it lists an ISBN. If only a search link appears, check ThriftBooks site access and look for failed requests in the background. ThriftBooks inventory or unreadable offer data can also cause the search-link fallback.

## Test Matrix

| Scenario | Expected Result |
|----------|----------------|
| In-stock matching ISBN, cheaper different edition | Primary price belongs to matching ISBN; different edition is separate |
| ISBN-10 and equivalent ISBN-13 | Same-edition match |
| Requested edition omitted from the default retailer page | Check the requested ISBN before showing a fallback |
| Other edition only | Primary ISBN search link and separate other-edition offer |
| No verified price, no access, or offline | ISBN search link; no guessed price |
| Click **Find at a library** on an ISBN-10 or ISBN-13 page | WorldCat opens in a new tab with that ISBN; no WorldCat lookup before clicking |
| Click **Search AbeBooks** or **Search Bookshop.org** | The store opens its ISBN search in a new tab; Bookshop.org gets the equivalent ISBN-13 for ISBN-10; no store lookup before clicking |
| ThriftBooks lookup fails | Retailer and library search links remain available |
| Shipping total unavailable | Item price is not presented as a delivered price |
| Non-book or missing ISBN | No injection |
