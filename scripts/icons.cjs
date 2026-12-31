// Draws the app icons into public/. Run with: node scripts/icons.cjs (needs Playwright).
const { chromium } = require('playwright');
const art = (pad, bg, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34" width="100%" height="100%"><rect width="34" height="34" rx="${r}" fill="${bg}"/><g transform="translate(17 17) scale(${pad}) translate(-17 -18.5)"><rect x="6" y="9" width="22" height="19" rx="4" fill="#fff"/><rect x="9" y="13" width="7" height="5" rx="1.5" fill="#f6bf26"/><rect x="18" y="13" width="7" height="5" rx="1.5" fill="#0b7a43"/><rect x="9" y="20" width="16" height="5" rx="1.5" fill="#0b57d0"/></g></svg>`;
const badge = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%"><path fill="#fff" fill-rule="evenodd" d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3m0 6v9h12V9z"/></svg>';
(async () => {
  const b = await chromium.launch();
  for (const [f, s, svg] of [['icon-192.png', 192, art(1.05, '#0b57d0', 7.5)], ['icon-512.png', 512, art(1.05, '#0b57d0', 7.5)], ['icon-maskable.png', 512, art(.9, '#0b57d0', 0)], ['apple-touch-icon.png', 180, art(1.05, '#0b57d0', 0)], ['badge.png', 96, badge]]) {
    const p = await b.newPage({ viewport: { width: s, height: s } });
    await p.setContent(`<body style="margin:0;width:${s}px;height:${s}px">${svg}`);
    await p.screenshot({ path: __dirname + '/../public/' + f, omitBackground: true });
  }
  await b.close();
})();
