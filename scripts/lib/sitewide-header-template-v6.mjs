import { SITEWIDE_HEADER_STYLE_TAG as V5_BASE_STYLE_TAG } from './sitewide-header-template.mjs';
import {
  SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG,
  SITEWIDE_CONTENT_DENSITY_STYLE_TAG,
} from './sitewide-content-density-v1.mjs';
import {
  SITEWIDE_VISUAL_REPAIR_SCRIPT_TAG,
  SITEWIDE_VISUAL_REPAIR_STYLE_TAG,
} from './sitewide-visual-repair-v2.mjs';
import { getWordPressSafeInlineScriptTag } from './wordpress-safe-inline-script.mjs';

export const SITEWIDE_HEADER_VERSION = 'v6';
export const SITEWIDE_HEADER_MARKER = `data-dtf-shell="header-${SITEWIDE_HEADER_VERSION}"`;
export const SITEWIDE_HEADER_REFERENCE = 'site/wordpress/assets/design-references/approved-sitewide-header-reference.json';

export const SITEWIDE_HEADER_STYLE_TAG = `${V5_BASE_STYLE_TAG}<style id="dtf-sitewide-header-v6-style">
/* V6 presentation correction: keep the canonical IA while reducing header bulk and visual noise. */
.dtf-global-header{box-shadow:0 6px 20px rgba(0,0,0,.14)!important}
.dtf-global-header__inner{min-height:74px!important;grid-template-columns:minmax(126px,158px) minmax(0,1fr) auto!important;gap:14px!important}
.dtf-global-brand{min-width:126px!important}
.dtf-global-brand__dtf{font-size:2.15rem!important;text-shadow:none!important}
.dtf-global-brand__genetics{margin-top:6px!important;font-size:.78rem!important;letter-spacing:.16em!important}
.dtf-global-brand__tag{display:none!important}
.dtf-global-tagline{display:none!important}
.dtf-global-nav{gap:2px!important}
.dtf-global-nav a{min-height:44px!important;padding:9px 9px!important;border-radius:8px!important;font-size:.82rem!important}
.dtf-global-nav a[aria-current="page"],.dtf-global-nav a.is-active{box-shadow:inset 0 0 0 1px rgba(117,220,125,.13)!important}
.dtf-global-actions{gap:1px!important}
.dtf-global-icon{width:44px!important;height:44px!important;border-radius:8px!important}
.dtf-global-icon svg{width:20px!important;height:20px!important}
@media(max-width:1320px){
  .dtf-global-header__inner{grid-template-columns:minmax(118px,146px) minmax(0,1fr) auto!important;gap:9px!important}
  .dtf-global-nav a{padding-inline:7px!important;font-size:.78rem!important}
}
/* responsive-exception: 1259px keeps the nine-destination shared header collapsed until the full row and its section menus fit without overlap (owner-approved THC Lab nav, 2027-01-01). */
@media(min-width:1121px) and (max-width:1259px){
  .dtf-global-header__inner{min-height:66px!important;grid-template-columns:minmax(0,1fr) auto auto!important}
  .dtf-global-brand{min-width:0!important}
  .dtf-global-nav{grid-template-columns:repeat(4,minmax(0,1fr))!important}
  .dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-nav{display:grid!important}
  .dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-menu{display:none!important}
  .dtf-global-nav.is-open{max-height:calc(100dvh - 110px);overflow-y:auto;overscroll-behavior:contain}
}
@media(max-width:1120px){
  .dtf-global-header__inner{min-height:66px!important;grid-template-columns:minmax(0,1fr) auto auto!important}
  .dtf-global-brand{min-width:0!important}
  .dtf-global-nav{grid-template-columns:repeat(4,minmax(0,1fr))!important}
  .dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-nav{display:grid!important}
  .dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-menu{display:none!important}
  .dtf-global-nav.is-open{max-height:calc(100vh - 110px);max-height:calc(100dvh - 110px);overflow-y:auto;overscroll-behavior:contain}
}
@media(max-width:700px){
  .dtf-global-nav{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
@media(max-width:480px){
  .dtf-global-nav,.dtf-global-nav.is-open{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}

/* Search is a native disclosure and GET form, so query entry works without JS. */
.dtf-global-header__inner{position:relative!important}
.dtf-global-search{margin:0!important;position:static!important}
.dtf-global-search__toggle{display:flex!important;align-items:center!important;justify-content:center!important;gap:6px!important;min-height:44px!important;padding:0 10px!important;border:1px solid rgba(255,255,255,.22)!important;border-radius:8px!important;background:rgba(255,255,255,.045)!important;color:#fff!important;font:inherit!important;font-size:.82rem!important;font-weight:800!important;list-style:none!important;cursor:pointer!important;white-space:nowrap!important}
.dtf-global-search__toggle::-webkit-details-marker{display:none!important}
.dtf-global-search__toggle svg{display:block!important;width:18px!important;height:18px!important;stroke:currentColor!important;fill:none!important;stroke-width:2!important}
.dtf-global-search__panel{position:absolute!important;top:100%!important;right:0!important;width:min(380px,100%)!important;max-height:calc(100vh - 100px)!important;max-height:calc(100dvh - 100px)!important;overflow:auto!important;overscroll-behavior:contain!important;padding:14px!important;border:1px solid rgba(126,207,126,.4)!important;border-radius:12px!important;background:#0b2518!important;color:#fff!important;box-shadow:0 16px 36px rgba(0,0,0,.3)!important;z-index:2!important}
.dtf-global-search:not([open]) .dtf-global-search__panel{display:none!important}
.dtf-global-search__form{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;gap:8px!important;margin:0!important}
.dtf-global-search__form label{grid-column:1/-1!important;font-weight:800!important;font-size:.9rem!important}
.dtf-global-search__form input{min-width:0!important;width:100%!important;min-height:44px!important;padding:8px 10px!important;border:1px solid #a0b6a5!important;border-radius:8px!important;background:#fff!important;color:#102b1a!important;font:inherit!important;font-size:16px!important}
.dtf-global-search__form button{min-height:44px!important;padding:0 12px!important;border:0!important;border-radius:8px!important;background:#d6eabc!important;color:#102b1a!important;font:inherit!important;font-weight:850!important;cursor:pointer!important}
.dtf-global-search__quick{display:flex!important;flex-wrap:wrap!important;gap:0 14px!important;margin-top:10px!important;border-top:1px solid rgba(255,255,255,.2)!important;padding-top:8px!important}
.dtf-global-search__quick strong{flex-basis:100%!important;font-size:.78rem!important;color:#c7d8cb!important}
.dtf-global-search__quick a{display:inline-flex!important;align-items:center!important;min-height:44px!important;color:#e7f4d6!important;text-decoration:underline!important;font-size:.85rem!important;font-weight:700!important}
.dtf-global-search :is(summary,input,button,a):focus-visible{outline:3px solid #d6eabc!important;outline-offset:3px!important}
@media(max-width:420px){.dtf-global-search__toggle{padding-inline:8px!important;gap:4px!important;font-size:.78rem!important}.dtf-global-search__toggle svg{width:16px!important;height:16px!important}}

/* Direct landing links and native, independently operable category disclosures. */
.dtf-global-header .dtf-global-nav-group{position:relative!important;display:flex!important;align-items:center!important;min-width:0!important}
.dtf-global-header .dtf-global-nav-disclosure{position:static!important;margin:0!important;padding:0!important;border:0!important;background:none!important}
.dtf-global-header .dtf-global-nav-disclosure>summary{display:flex!important;align-items:center!important;justify-content:center!important;width:44px!important;min-width:44px!important;height:44px!important;margin:0!important;padding:0!important;list-style:none!important;cursor:pointer!important;border:1px solid transparent!important;border-radius:8px!important;background:transparent!important;color:#f3f7f4!important;font:inherit!important;font-size:1.15rem!important;line-height:1!important}
.dtf-global-header .dtf-global-nav-disclosure>summary::-webkit-details-marker{display:none!important}
.dtf-global-header .dtf-global-nav-disclosure>summary:hover,.dtf-global-header .dtf-global-nav-disclosure[open]>summary{background:#194a2b!important;border-color:#8fc990!important}
.dtf-global-header .dtf-global-nav-disclosure[open]>summary span{transform:rotate(180deg)}
.dtf-global-header .dtf-global-nav-disclosure:not([open])>.dtf-global-nav-panel{display:none!important}
.dtf-global-header .dtf-global-nav-panel{position:absolute!important;top:100%!important;left:0!important;z-index:3!important;width:min(270px,calc(100vw - 32px))!important;max-height:calc(100dvh - 105px)!important;overflow:auto!important;overscroll-behavior:contain!important;display:grid!important;gap:4px!important;padding:8px!important;border:1px solid #6ba578!important;border-radius:12px!important;background:#0b2b1b!important;box-shadow:0 12px 28px rgba(0,0,0,.3)!important}
.dtf-global-header .dtf-global-nav-group:last-child .dtf-global-nav-panel{left:auto!important;right:0!important}
.dtf-global-header .dtf-global-nav-panel a{display:flex!important;align-items:center!important;justify-content:flex-start!important;min-height:44px!important;padding:10px 12px!important;white-space:normal!important;text-align:left!important;line-height:1.35!important;text-decoration:none!important}
.dtf-global-header .dtf-global-nav :is(a,summary):focus-visible{outline:3px solid #d6eabc!important;outline-offset:2px!important}
/* responsive-exception: 1259px keeps the nine-destination shared header collapsed until the full row and its section menus fit without overlap (owner-approved THC Lab nav, 2027-01-01). */
@media(min-width:1121px) and (max-width:1259px){
  .dtf-global-header .dtf-global-nav,.dtf-global-header .dtf-global-nav.is-open{grid-template-columns:minmax(0,1fr)!important;align-items:start!important}
  .dtf-global-header .dtf-global-nav>a,.dtf-global-header .dtf-global-nav-group>a{justify-content:flex-start!important;text-align:left!important}
  .dtf-global-header .dtf-global-nav-group{display:block!important}
  .dtf-global-header .dtf-global-nav-group>a{display:flex!important;margin-right:48px!important;min-height:44px!important}
  .dtf-global-header .dtf-global-nav-disclosure>summary{position:absolute!important;top:0!important;right:0!important;border-color:rgba(255,255,255,.2)!important}
  .dtf-global-header .dtf-global-nav-panel{position:static!important;width:auto!important;max-height:none!important;margin:4px 0 4px 12px!important;box-shadow:none!important;overflow:visible!important}
}
@media(max-width:1120px){
  .dtf-global-header .dtf-global-nav,.dtf-global-header .dtf-global-nav.is-open{grid-template-columns:minmax(0,1fr)!important;align-items:start!important}
  .dtf-global-header .dtf-global-nav>a,.dtf-global-header .dtf-global-nav-group>a{justify-content:flex-start!important;text-align:left!important}
  .dtf-global-header .dtf-global-nav-group{display:block!important}
  .dtf-global-header .dtf-global-nav-group>a{display:flex!important;margin-right:48px!important;min-height:44px!important}
  .dtf-global-header .dtf-global-nav-disclosure>summary{position:absolute!important;top:0!important;right:0!important;border-color:rgba(255,255,255,.2)!important}
  .dtf-global-header .dtf-global-nav-panel{position:static!important;width:auto!important;max-height:none!important;margin:4px 0 4px 12px!important;box-shadow:none!important;overflow:visible!important}
}
@media(forced-colors:active){.dtf-global-header .dtf-global-nav-disclosure>summary,.dtf-global-header .dtf-global-nav-panel{border-color:ButtonText!important}.dtf-global-header .dtf-global-nav :is(a,summary):focus-visible{outline-color:Highlight!important}}
</style>${SITEWIDE_CONTENT_DENSITY_STYLE_TAG}${SITEWIDE_VISUAL_REPAIR_STYLE_TAG}`;

export const SITEWIDE_MOBILE_POLISH_STYLE_TAG = String.raw`<style id="dtf-sitewide-mobile-polish-v1-style">
@media(max-width:700px){
:root{--dtf-mobile-gutter:16px;--dtf-mobile-section:clamp(38px,10vw,54px);--dtf-mobile-radius:16px;--dtf-global-header-height:66px}
html{scroll-padding-top:calc(var(--dtf-global-header-height) + 12px)!important}
body{font-size:16px!important;overflow-x:clip!important}
.dtf-global-header__inner{width:calc(100% - 20px)!important;min-height:66px!important;padding:7px 0!important;gap:6px!important}
.dtf-global-brand__dtf{font-size:1.72rem!important;line-height:.78!important}
.dtf-global-brand__genetics{margin-top:5px!important;font-size:.62rem!important;letter-spacing:.13em!important}
.dtf-global-brand__tag,.dtf-global-tagline{display:none!important}
.dtf-global-actions__icons{gap:0!important}
.dtf-global-icon{width:44px!important;height:44px!important;border-radius:10px!important}
.dtf-global-menu{min-width:44px!important;height:44px!important;border-radius:10px!important;padding-inline:10px!important;background:rgba(255,255,255,.065)!important}
.dtf-global-nav,.dtf-global-nav.is-open{grid-template-columns:repeat(2,minmax(0,1fr))!important}
.dtf-global-nav.is-open{margin:4px 0 2px!important;padding:10px!important;gap:7px!important;border:1px solid rgba(126,207,126,.2)!important;border-radius:15px!important;background:linear-gradient(180deg,rgba(5,31,18,.99),rgba(3,23,14,.99))!important;box-shadow:0 16px 36px rgba(0,0,0,.24)!important}
.dtf-global-nav a{min-height:46px!important;padding:10px 12px!important;border:1px solid rgba(255,255,255,.055)!important;border-radius:10px!important;background:rgba(255,255,255,.025)!important;font-size:.82rem!important;line-height:1.15!important;white-space:normal!important;text-align:center!important}
.dtf-global-nav a[aria-current="page"],.dtf-global-nav a.is-active{border-color:rgba(129,224,132,.28)!important;background:linear-gradient(180deg,#247d40,#155d2e)!important}
.v3 .wrap,.dtf-page .dtf-wrap,.dtf-v1 .wrap,.dtf-v1 .gen-wrap,.dtf-v1 .adult-note,.game-hub-page .wrap,body:has(.tool-chooser) .wrap,.dtf-footer-v3 .inner{width:calc(100% - (var(--dtf-mobile-gutter) * 2))!important;margin-inline:auto!important}
.v3 .hero,.dtf-page .dtf-hero,.dtf-v1 .site-hero,.dtf-v1 .genetics-hero{padding-block:clamp(36px,10vw,52px)!important}
.v3 .hero h1,.dtf-page .dtf-hero h1,.dtf-v1 h1,.game-hub-page .hero h1{font-size:clamp(2.15rem,10vw,3.25rem)!important;line-height:.98!important;letter-spacing:-.045em!important;text-wrap:balance!important}
.v3 .lede,.dtf-page .dtf-lede,.dtf-v1 .hero-copy>p:not(.eyebrow),.dtf-v1 .genetics-hero-copy>p:not(:first-child),.game-hub-page .hero p,body:has(.tool-chooser) .hero p{font-size:1rem!important;line-height:1.58!important}
.v3 .section,.dtf-page .dtf-section,.dtf-v1 .section,.dtf-v1 .gen-section,.game-hub-page .content,body:has(.tool-chooser) .section{padding-block:var(--dtf-mobile-section)!important}
.v3 .heading,.dtf-page .dtf-heading,.dtf-v1 .section-heading,.dtf-v1 .gen-heading,.game-hub-page .section-heading,body:has(.tool-chooser) .section-heading{grid-template-columns:1fr!important;align-items:start!important;margin-bottom:22px!important;gap:10px!important}
.v3 .heading h2,.dtf-page .dtf-heading h2,.dtf-v1 .section-heading h2,.dtf-v1 .gen-heading h2,.game-hub-page .section-heading h2,body:has(.tool-chooser) .section-heading h2{font-size:clamp(1.75rem,8vw,2.5rem)!important;line-height:1.02!important}
.v3 :where(p,li),.dtf-page :where(p,li),.dtf-v1 :where(p,li),.lhv3 :where(p,li),.game-hub-page :where(p,li),body:has(.tool-chooser) :where(p,li){font-size:1rem!important;line-height:1.58!important}
.v3 .feature,.v3 .release,.v3 .path,.v3 .lesson,.v3 .visual,.dtf-page .dtf-card,.dtf-page .dtf-path-card,.dtf-page .dtf-flow>article,.dtf-v1 .collection-card,.dtf-v1 .line-card,.game-hub-page .card,body:has(.tool-chooser) .tool-feature,body:has(.tool-chooser) .flow>article{min-height:0!important;border-radius:var(--dtf-mobile-radius)!important;box-shadow:0 8px 20px rgba(12,39,23,.07)!important}
.v3 .feature-copy,.v3 .release-copy,.v3 .path,.v3 .lesson,.dtf-page .dtf-card-copy,.dtf-page .dtf-path-card,.dtf-page .dtf-flow>article,.dtf-v1 .collection-card,.dtf-v1 .line-card,.game-hub-page .card,body:has(.tool-chooser) .tool-feature,body:has(.tool-chooser) .flow>article{padding:18px!important}
.v3 .actions,.dtf-page .dtf-actions,.dtf-v1 .actions,.dtf-v1 .genetics-actions,.game-hub-page .actions,body:has(.tool-chooser) .actions{display:grid!important;grid-template-columns:1fr!important;width:100%!important;gap:9px!important}
.v3 .actions>*,.dtf-page .dtf-actions>*,.dtf-v1 .actions>*,.dtf-v1 .genetics-actions>*,.game-hub-page .actions>*,body:has(.tool-chooser) .actions>*{width:100%!important;min-height:48px!important;justify-content:center!important;text-align:center!important;border-radius:12px!important}
.dtf-v1 .hero-grid,.dtf-v1 .contact-hero,.dtf-v1 .genetics-hero,.dtf-v1 .gallery-standard,.dtf-v1 .parent-panel,.dtf-v1 .release-panel,.dtf-v1 .catalog-standard,.dtf-v1 .standard-grid,.dtf-v1 .privacy-wrap{grid-template-columns:1fr!important;gap:22px!important}
.dtf-v1 .collection-grid,.dtf-v1 .line-grid,.dtf-v1 .about-system-grid,.dtf-v1 .about-grid,.dtf-v1 .principle-grid,.dtf-v1 .community-signal-grid,.dtf-v1 .participation-grid,.dtf-v1 .record-flow,.dtf-v1 .route-grid{grid-template-columns:1fr!important;gap:14px!important}
.dtf-v1 .genetics-board,.dtf-v1 .gallery-stage,.dtf-v1 .standard-intro,.dtf-v1 .parent-panel,.dtf-v1 .release-copy,.dtf-v1 .standard-copy,.dtf-v1 .about-hero-panel,.dtf-v1 .about-cta,.dtf-v1 .community-command,.dtf-v1 .contact-router-preview,.dtf-v1 .privacy-intro{min-height:0!important;padding:20px!important;border-radius:18px!important}
.dtf-v1 .collection-card,.dtf-v1 .line-card,.dtf-v1 .about-card,.dtf-v1 .participation-card,.dtf-v1 .route-card,.dtf-v1 .record-step{min-height:0!important;padding:18px!important}
.dtf-v1 .gallery-stage{min-height:0!important}
.dtf-v1 .board-stats{grid-template-columns:1fr!important;gap:8px!important}
.dtf-v1 .standard-intro,.dtf-v1 .standard-title,.dtf-v1 .privacy-intro{position:relative!important;top:auto!important}
.dtf-v1 .release-list li a{padding:15px 16px!important;align-items:flex-start!important}
.dtf-v1 .record-step+.record-step{border-left:0!important;border-top:1px solid rgba(16,43,26,.14)!important}
.dtf-page .dtf-quickgrid,.game-hub-page .quicknav,body:has(.tool-chooser) .quicknav{margin-inline:calc(var(--dtf-mobile-gutter) * -1)!important;width:calc(100% + (var(--dtf-mobile-gutter) * 2))!important;padding:8px var(--dtf-mobile-gutter) 10px!important;scroll-padding-inline:var(--dtf-mobile-gutter)!important}
.dtf-page .dtf-quickgrid a,.game-hub-page .quicknav a,body:has(.tool-chooser) .quicknav a{min-width:126px!important;border-radius:12px!important}
.dtf-page :where(figure,picture),.v3 :where(figure,picture),.dtf-v1 :where(figure,picture),.lhv3 :where(figure,picture){max-width:100%!important;margin-inline:0!important}
.dtf-page :where(img,video),.v3 :where(img,video),.dtf-v1 :where(img,video),.lhv3 :where(img,video){max-width:100%!important;height:auto!important}
.lhv3{padding-top:8px!important}
.lhv3 .lhv3-wrap{width:calc(100% - 20px)!important}
.lhv3 .lhv3-hero,.lhv3 .lhv3-content,.lhv3 .lhv3-sidebar,.lhv3 .lhv3-right-rail{border-radius:14px!important}
.lhv3 .lhv3-content{padding:20px 16px!important}
.lhv3 .lhv3-hero{padding:20px 16px!important}
.lhv3 .lhv3-right-rail{gap:10px!important}
.dtf-footer-v3{padding-bottom:max(22px,env(safe-area-inset-bottom))!important}
}
@media(max-width:420px){
:root{--dtf-mobile-gutter:14px}
.dtf-global-header__inner{width:calc(100% - 14px)!important}
.dtf-global-brand__dtf{font-size:1.58rem!important}
.dtf-global-brand__genetics{font-size:.56rem!important}
.dtf-global-icon{width:44px!important;height:44px!important}
.dtf-global-menu{min-width:44px!important;height:44px!important;padding-inline:8px!important}
.dtf-global-nav,.dtf-global-nav.is-open{grid-template-columns:repeat(2,minmax(0,1fr))!important}
.dtf-global-nav a{min-height:44px!important;padding:9px 8px!important;font-size:.78rem!important}
.v3 .hero h1,.dtf-page .dtf-hero h1,.dtf-v1 h1,.game-hub-page .hero h1{font-size:clamp(2rem,10.5vw,2.8rem)!important}
.v3 .feature-copy,.v3 .release-copy,.v3 .path,.v3 .lesson,.dtf-page .dtf-card-copy,.dtf-page .dtf-path-card,.dtf-page .dtf-flow>article,.dtf-v1 .collection-card,.dtf-v1 .line-card,.dtf-v1 .about-card,.dtf-v1 .participation-card,.dtf-v1 .route-card,.dtf-v1 .record-step,.game-hub-page .card,body:has(.tool-chooser) .tool-feature,body:has(.tool-chooser) .flow>article{padding:16px!important}
.dtf-v1 .genetics-board,.dtf-v1 .gallery-stage,.dtf-v1 .standard-intro,.dtf-v1 .parent-panel,.dtf-v1 .release-copy,.dtf-v1 .standard-copy,.dtf-v1 .about-hero-panel,.dtf-v1 .about-cta,.dtf-v1 .community-command,.dtf-v1 .contact-router-preview,.dtf-v1 .privacy-intro{padding:18px!important}
}
</style>`;

const searchIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path></svg>';
const cartIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="20" r="1"></circle><circle cx="19" cy="20" r="1"></circle><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6"></path></svg>';

export const SITEWIDE_HEADER_HTML = String.raw`<header class="dtf-global-header" data-dtf-shell="header-v6" data-dtf-sitewide-header="canonical-five-v1"><div class="dtf-global-header__inner"><a class="dtf-global-brand" href="/" aria-label="DTF Genetics Dream the Future home"><span class="dtf-global-brand__dtf">DTF</span><span class="dtf-global-brand__genetics">GENETICS</span><span class="dtf-global-brand__tag">DREAM THE FUTURE <span class="dtf-global-brand__arrow" aria-hidden="true">›</span></span></a><button class="dtf-global-menu" type="button" aria-expanded="false" aria-controls="dtf-global-primary-nav" aria-label="Open primary navigation menu">Menu</button><nav id="dtf-global-primary-nav" class="dtf-global-nav" aria-label="Primary navigation"><a href="/" data-dtf-nav-group="home">Home</a><div class="dtf-global-nav-group"><a href="/learn/" data-dtf-nav-group="thc-lab">THC Lab</a><details class="dtf-global-nav-disclosure"><summary aria-label="More THC Lab destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/learn/start-here/" data-dtf-nav-secondary="true">Start here</a><a href="/learn/infographics/" data-dtf-nav-secondary="true">Visual library</a><a href="/learn/search/" data-dtf-nav-secondary="true">Search learning resources</a></div></details></div><a href="/learn/encyclopedia/" data-dtf-nav-group="encyclopedia">Encyclopedia</a><div class="dtf-global-nav-group"><a href="/courses/" data-dtf-nav-group="academy">Academy</a><details class="dtf-global-nav-disclosure"><summary aria-label="More Academy destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/learn/learning-hub/cultivation-technician-i/" data-dtf-nav-secondary="true">Cultivation Technician I</a><a href="/learn/learning-hub/cultivation-technician-ii/" data-dtf-nav-secondary="true">Cultivation Technician II</a><a href="/courses/#credentials" data-dtf-nav-secondary="true">Credentials</a></div></details></div><div class="dtf-global-nav-group"><a href="/tools/" data-dtf-nav-group="tools">Tools</a><details class="dtf-global-nav-disclosure"><summary aria-label="More Tools destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/tools/#choose-tool" data-dtf-nav-secondary="true">Find a tool</a><a href="/tools/#measure" data-dtf-nav-secondary="true">Measurement tools</a><a href="/tools/#diagnose" data-dtf-nav-secondary="true">Diagnostic tools</a><a href="/tools/#learn" data-dtf-nav-secondary="true">Learning tools</a></div></details></div><div class="dtf-global-nav-group"><a href="/atlas/" data-dtf-nav-group="atlases">Atlases</a><details class="dtf-global-nav-disclosure"><summary aria-label="More Atlases destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/atlas/" data-dtf-nav-secondary="true">Plant Atlas</a><a href="/terpene-atlas/" data-dtf-nav-secondary="true">Terpene Atlas</a></div></details></div><a href="/games/" data-dtf-nav-group="games">Games</a><div class="dtf-global-nav-group"><a href="/seeds/" data-dtf-nav-group="genetics">Genetics</a><details class="dtf-global-nav-disclosure"><summary aria-label="More Genetics destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/seeds/" data-dtf-nav-secondary="true">Seeds</a><a href="/breeder-pedigree/" data-dtf-nav-secondary="true">Breeding &amp; Pedigree Builder</a><a href="/learn/genetics-breeding/" data-dtf-nav-secondary="true">Genetics &amp; Breeding Education</a></div></details></div><div class="dtf-global-nav-group"><a href="/community/" data-dtf-nav-group="community">Community</a><details class="dtf-global-nav-disclosure"><summary aria-label="More Community destinations"><span aria-hidden="true">▾</span></summary><div class="dtf-global-nav-panel"><a href="/gallery/" data-dtf-nav-secondary="true">Photo gallery</a><a href="/contact/" data-dtf-nav-secondary="true">Contact us</a></div></details></div></nav><div class="dtf-global-actions"><div class="dtf-global-actions__icons"><details class="dtf-global-search"><summary class="dtf-global-search__toggle" aria-label="Search DTF Genetics">${searchIcon}<span>Search</span></summary><div class="dtf-global-search__panel"><form class="dtf-global-search__form" role="search" method="get" action="/"><label for="dtf-global-search-query">Search DTF Genetics</label><input id="dtf-global-search-query" name="s" type="search" placeholder="Enter a search term" required maxlength="120"><button type="submit">Search</button></form><div class="dtf-global-search__quick"><strong>Browse directly</strong><a href="/learn/encyclopedia/">Encyclopedia</a><a href="/tools/">Tools</a><a href="/courses/">Courses</a><a href="/games/">Games</a><a href="/community/">Community</a></div></div></details></div><span class="dtf-global-tagline">Teaching<br>Healthy Cultivation</span></div></div></header>`;

const SITEWIDE_HEADER_SCRIPT=String.raw`(function(){function norm(p){return p==='/'?'/':'/'+String(p||'/').split('/').filter(Boolean).join('/')+'/';}function enhanceCourseLayout(){var root=document.querySelector('.lhv3');if(!root||root.querySelector('.lhv3-right-rail'))return;var main=root.querySelector('.lhv3-main');var layout=root.querySelector('.lhv3-layout');if(!main||!layout)return;var toc=null,objective=null;Array.prototype.slice.call(main.children).forEach(function(child){if(child.classList.contains('lhv3-toc'))toc=child;if(child.classList.contains('lhv3-objective'))objective=child;});if(!toc&&!objective)return;var rail=document.createElement('aside');rail.className='lhv3-right-rail';rail.setAttribute('aria-label','Lesson context');if(toc)rail.appendChild(toc);if(objective)rail.appendChild(objective);layout.appendChild(rail);}function boot(){var header=document.querySelector('[data-dtf-shell="header-v6"]');if(!header)return;var menu=header.querySelector('.dtf-global-menu');var nav=header.querySelector('.dtf-global-nav');var search=header.querySelector('.dtf-global-search');if(!search||search.tagName!=='DETAILS')search=null;var groups=[],pointerActive=false,pointerEpoch=0;function closeGroups(except,restoreFocus){var closed=false;groups.forEach(function(group){if(group!==except&&group.open){group.open=false;if(restoreFocus&&!closed)group.querySelector('summary').focus();closed=true;}});return closed;}function closeOutsideGroups(target){groups.forEach(function(group){if(group.open&&!group.contains(target))group.open=false;});}function closeSearch(restoreFocus){if(!search||!search.open)return;search.open=false;if(restoreFocus)search.querySelector('summary').focus();}function setOpen(open){if(!menu||!nav)return;if(open)closeSearch(false);else closeGroups(null,false);nav.classList.toggle('is-open',open);menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close primary navigation menu':'Open primary navigation menu');}if(menu&&nav&&!menu.dataset.bound){menu.dataset.bound='1';groups=Array.prototype.slice.call(header.querySelectorAll('.dtf-global-nav-disclosure'));groups.forEach(function(group){group.addEventListener('toggle',function(){if(group.open){closeGroups(group,false);closeSearch(false);}});});if(search){search.addEventListener('click',function(event){if(!search.open&&event.target&&event.target.closest('summary')===search.querySelector('summary'))setOpen(false);});search.addEventListener('toggle',function(){if(search.open)setOpen(false);});}menu.addEventListener('click',function(){setOpen(!nav.classList.contains('is-open'));});nav.addEventListener('click',function(event){if(event.target&&event.target.closest('a'))setOpen(false);});document.addEventListener('pointerdown',function(){pointerEpoch++;pointerActive=true;},true);document.addEventListener('pointerup',function(){var epoch=pointerEpoch;window.setTimeout(function(){if(pointerEpoch===epoch)pointerActive=false;},500);},true);document.addEventListener('pointercancel',function(){pointerActive=false;},true);document.addEventListener('keydown',function(event){pointerActive=false;if(event.key==='Escape'&&search&&search.open){closeSearch(true);return;}if(event.key==='Escape'&&closeGroups(null,true))return;if(event.key==='Escape'&&nav.classList.contains('is-open')){setOpen(false);menu.focus();}});document.addEventListener('click',function(event){pointerActive=false;if(search&&search.open&&!search.contains(event.target))closeSearch(false);closeOutsideGroups(event.target);if(nav.classList.contains('is-open')&&!header.contains(event.target)){setOpen(false);}});header.addEventListener('focusout',function(event){if(pointerActive)return;if(event.relatedTarget)closeOutsideGroups(event.relatedTarget);if(event.relatedTarget&&!header.contains(event.relatedTarget)){closeSearch(false);if(nav.classList.contains('is-open'))setOpen(false);}});window.addEventListener('resize',function(){if(window.innerWidth>1259)setOpen(false);});header.setAttribute('data-dtf-menu-ready','true');}var path=norm(location.pathname);header.querySelectorAll('.dtf-global-nav a').forEach(function(a){if(a.dataset.dtfNavSecondary==='true')return;var href=norm(a.getAttribute('href')||'/');var group=a.dataset.dtfNavGroup||'';var active=false;if(group==='home')active=path==='/';else if(group==='thc-lab')active=/^\/(learn|education|yellow-leaves)\//.test(path)&&!/^\/learn\/(learning-hub|encyclopedia|genetics-breeding)\//.test(path);else if(group==='encyclopedia')active=/^\/learn\/encyclopedia\//.test(path);else if(group==='academy')active=/^\/(courses|learn\/learning-hub)\//.test(path);else if(group==='tools')active=/^\/(tools|growlens|thc-grow-doc|ph-meter|tds-meter|vpd-chart|ppfd-chart|water-quality-lab|fertigation-lab|dryback-lab|dew-point|environment-control|ipm-scout|dry-cure-lab|grow-planner|substrate-calculator|co2-ventilation|photoperiod-planner|plant-growth-tracker|root-zone-temperature|dilution-calculator|unit-converter|applied-learning|science-labs|anatomy-explorer)\//.test(path);else if(group==='atlases')active=/^\/(atlas|terpene-atlas)\//.test(path);else if(group==='games')active=/^\/games\//.test(path);else if(group==='genetics')active=/^\/(seeds|breeder-pedigree|learn\/genetics-breeding)\//.test(path);else if(group==='community')active=/^\/(community|gallery)\//.test(path);else if(group==='shop')active=/^\/(shop|product|cart|checkout|my-account)\//.test(path);else active=path.indexOf(href)===0;a.classList.toggle('is-active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});setOpen(false);enhanceCourseLayout();}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();})();`;
export const SITEWIDE_HEADER_SCRIPT_TAG = `${getWordPressSafeInlineScriptTag('dtf-sitewide-header-v6-script',SITEWIDE_HEADER_SCRIPT)}${SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG}${SITEWIDE_VISUAL_REPAIR_SCRIPT_TAG}`;

export function getWordPressSitewideHeaderBlock(extraStyle = '') {
  return `<!-- wp:html -->${SITEWIDE_HEADER_STYLE_TAG}${extraStyle}${SITEWIDE_MOBILE_POLISH_STYLE_TAG}${SITEWIDE_HEADER_HTML}${SITEWIDE_HEADER_SCRIPT_TAG}<!-- /wp:html -->`;
}
