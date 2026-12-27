// Gallery adapters in the order discovery interleaves them (the last three,
// from ./accelerators.js, read accelerator portfolios rather than galleries). Each exports
// `name` and `listing({ limit })`, an async iterator of
// { url, name?, industryHint?, countryHint?, sourceRef }.
//
// Not yet adapted: The FWA (client-rendered), Land-book, Lapa Ninja, Web Design Inspiration,
// Saaspo and Maxibestof (403 behind a bot challenge), SiteInspire (403/429),
// CSS Reel (now a casino affiliate page), Unsection (lists sections, not sites;
// the site link is only on each section page),
// Supahero (hero sections, now folded into screensdesign.com), Made in Webflow
// (no outbound site links in the served HTML), CSSMania (links behind bit.ly),
// Web Guru Awards (mostly small businesses, tools and personal pages), bestcss.in
// (mostly agency and local-business submissions), Muzli (inspiration is articles and
// shots, not a site list),
// CSS Awards (cssawards.net, now a parked domain), UIJar (the domain now hosts an
// unrelated business), DesignRush and Web Design Museum (403 behind a bot challenge),
// Websitevice (small category pages of mixed quality, robots.txt asks a 10s crawl delay),
// Minimalissimo (product and interior design, not websites), Page Collective (app
// flows and screens, not sites), SaaS Websites (no outbound site links), GSAP showcase
// (a handful of sites in the served HTML), Call to Inspiration and Communication Arts
// Webpicks (client-rendered), Web Design Awards (webdesignawards.io, paid submissions
// from agencies and local businesses), Fonts In Use (robots.txt asks a 10s crawl
// delay; since adapted with its requests spaced 10s apart, see fontsinuse.js), UI UX Showcase (mostly design resources and tools, not sites), Light Mode
// Design (now a shop), SaaS Interface (app screens), Super Creative (a studio site),
// Made on Tilda (no outbound site links), Portfolio Village (not a site gallery),
// Looks Like Good Design (creative work of every kind, not websites), Framer Websites
// (an agency site, not a gallery), One Page Mania (now redirects to an agency site),
// startups.gallery (a startup and jobs directory), Next.js showcase (a handful of sites),
// Design Inspiration (design-inspiration.net, industrial and product design, not
// websites), Readymag showcase (the page is gone), Shopify examples
// (a handful of stores), Three.js showcase
// (mostly WebGL demos, games and experiments, not sites), Sanity's showcase (robots.txt
// disallows /showcase), Strapi showcases (mostly small local businesses), Craft CMS
// showcase (now redirects to the home page, whose few links are agency case studies),
// ProcessWire sites directory, Readymag examples and Remix showcase (no site links in
// the served HTML), Hugo, Payload, Storyblok, DatoCMS, Directus and Svelte showcases (404),
// Prismic showcase and Ghost Explore (only a handful of sites in the served HTML),
// Site Builder Report inspiration (mostly small businesses, many affiliate links),
// Codrops inspiration roundups (403 behind a bot challenge), Webby Awards winners
// (client-rendered), Made with Vue.js, React and Laravel (mostly apps and side
// projects), Klim's In Use (mostly print),
// Barba.js showcase (read from Firestore
// behind an encrypted client key), Wix Studio inspiration (no site links in the served
// HTML), Design Made in Germany (a design blog and agency directory, not a site gallery),
// Wagtail's own showcase (wagtail.org/showcase, a few case studies; Made with Wagtail is
// its site list), Design Inspiration (design-inspiration.net, product design, not websites),
// Drupal case studies (robots.txt asks a 10s crawl delay), Cargo examples and the Webflow,
// Builder.io, Concrete CMS and Contao showcases (404), Elementor and Bricks showcases (no
// site links in the served HTML), October CMS, Grav, Jamstack, Neos, TYPO3 and Umbraco
// showcases (404), GDWEB and Webzooo (robots.txt disallows every crawler), Bookma! (now a reading app),
// The Whimsical Web (a small webring of personal pages), A Fresh Website and Good Cart
// (behind Vercel's bot checkpoint), Minimal Sites (dormant since about 2011), LP-web
// (campaign landing pages deep inside large corporate sites), Lately (interaction
// clips posted on X, not sites), design.fish and Inspiration Supply (no site links
// in the served HTML), Awwwards Developer Award and Sites of the Month (nearly every
// entry is already a Site of the Day), landingpage.fyi and CTA Examples (affiliate
// tool links and section clips, not a list of sites), Craftwork's website inspiration
// (mirrors Curated's entries and images), Saved, Webpo and Websites on Display (no site
// links in the served HTML), Straightline bookmark, RDLP's LP Archive and
// Inspirationde (403 behind a bot challenge), stunning.design, regards.design and
// Memorables (no site links in the served HTML), curateDB (a directory of design
// resources, not sites), Rebrand Gallery (brand identities, not websites), Startup Inspire and
// CSS Luxury (403 behind a bot challenge), Design Spells (429), Framer Awards (about
// 25 winners a year), Best Designs On X (posts on X, not sites), delights.design and
// Inspiration Index (403 behind a bot challenge), save.design, Inspo MCP, swaggin and
// Step1's gallery (no site links in the served HTML), refs.gallery (behind Vercel's
// bot checkpoint), Deslove (mostly Dribbble and Behance shots, not sites), The Index
// (studio pages link to Instagram, not the studio's site) and Awesome Marketing
// Websites (only the featured site in the served HTML), Load More (robots.txt asks a 10s
// crawl delay), Exhibita (mirrors Awwwards' entries and links back to them), coolest.design
// (mostly UI components and experiments, few site links), Landdding (open submissions,
// many small businesses), Brutal Web (a Readymag page whose entries link to Are.na),
// movin.design (motion components and icons, not sites), Inspora (posts and creators,
// not sites), OKAY DEV (a community of articles and profiles), The Colophon (no site
// links in the served HTML), Prettyfolio (the domain now serves gambling spam), foliofolio
// (a parked domain), Visual Journal (brand identity projects linking to their designers),
// Web3Inspiration (32 sites, no new entries since January 2025), CreateToday examples
// (403 behind a bot challenge, mostly small businesses), Web Design Garden (many
// recruiting and campaign subpages of corporate sites; since adapted with those skipped,
// see webdesigngarden.js) and Gendai Design (no new entries since August 2023), Best Web Gallery (bestwebgallery.com, no new entries since 2016),
// CSS Crème's showcase (behind Vercel's bot checkpoint), Uncommon Gallery (the domain
// now redirects to a parked lander) and Foxora Showcase (a registry of rebuild prompts, about 100 references),
// DTC Patterns (brand pages carry no outbound site links), Awwwesome (about 18 sites, ignores
// paging, no new entries since September 2025), Designeer's Recent Design (403 behind a bot
// challenge), aiwebsites.design (a domain for sale) and saasy.design (a parked lander),
// CSS Remix (now a page of CSS links), Unicorn Studio's showcase (client-rendered),
// The Inspiration (design articles of every kind, not websites), PagesThatPrint (indie
// SaaS submissions, its pages are mostly launch-directory badges) and steep.design (no
// site links in the served HTML); CTA Gallery, passed over then for its templates, is
// now adapted (ctagallery.js),
// Supercharge Design (a UI course whose site list is mostly corporate home pages),
// Interface Index (B2B interface elements, not sites), WeLoveWP and dbcut (403 behind a
// bot challenge), Websites That Convert (no site links in the served HTML),
// Commerce Cream (the domain no longer resolves), SITEJOY (a domain for sale),
// oolala.space (client-rendered, a handful of sites in the served HTML), siteu.io
// (client-rendered, no sitemap), BuildinFramer (the domain does not resolve),
// posts.design (no site links in the served HTML), Social Proof Examples (video
// clips of testimonials, not sites), UI Bits (a newsletter), PFolios (client-rendered,
// "available soon"), Speedlify's Eleventy community list (mostly developer blogs),
// Coherent Design (app UI screens, not sites), Web Design Pub (the domain does not
// resolve), WebCurate (a directory of useful sites and tools, not a design gallery),
// Inspiration UI (no new entries in years), HyperFramer (Framer templates), Calltoidea
// (UI elements, not sites), LandingPicks (client-rendered), Hoverstate (its TLS handshake
// fails), Astonishing Awards (client-rendered), TopDesignKing and WebsURL (mostly paid
// submissions from small businesses and SEO tools), Soreiine! (no site links in the
// served HTML), URAGAWA (401), Modulesss (sections of mostly small local business and
// recruiting sites, no new entries since December 2024), GOOD PORTFOLIO (30 of its 223
// portfolios in the served HTML, detail pages carry several unlabeled links), cms design
// (mostly small local companies and recruiting pages), Zzrock (no new entries since
// 2019), Shopify Hydrogen showcase (about 15 stores), webdesign-journal.de (no site links
// in the served HTML), archives.design (print design archives, not websites),
// Stock (stock.pulpxstyle.com), ウェブコレ and 週刊ウェブデザイン (403 behind a bot
// challenge), Mag Collection (404), マネるデザイン研究所, Studio Showcase and Viewport UI
// (no site links in the served HTML), trending.design (a domain for sale),
// Design Library (design-library.jp), web-mihon, W-Finder, Daily Web Design and
// Webstudio's showcase (403 behind a bot challenge), Good Design Web (520), Webframe
// (archived), Minimal Exhibit (a WordPress error page), pages.xyz (a parked lander),
// NavNav+ (the domain now serves gambling spam), The Best Designs, Web Design
// Ranked and webdesignsample.net (the domains do not respond), Web Anatomy (no site
// links in the served HTML), MyCodelessWebsite (robots.txt asks a 50s crawl delay),
// HTML5 Gallery (now casino spam), CartFrenzy and SaaS CSS (no new entries in years),
// StyleTheWeb (mostly small local businesses), Sites Gallery (a design blog that
// links to other galleries), PageCrush, GalleryRush, The CSS Gallery List and Design
// Everywhere (403 behind a bot challenge), Foleo (no site links in the served HTML),
// UI Sections (sections only, no site links), Tau Magazine (no new entries since 2020),
// sps collection (no new entries since 2023), web-selection.com (a domain for sale),
// Stash (a directory of about 190 tools, foundries and studios), ListOfWebsites (an
// SEO directory whose counts contradict themselves), Browse.Cool and wwwtf.site (no site
// links in the served HTML), Insposite (a handful of sites in the served HTML)
// and Motion Sites (403 behind a bot challenge), Kage (mostly Product Hunt launches
// and app screens), Landing Pages Explained (copywriting teardowns of indie products),
// collected.li (eight random sites a visit), ARTNOC and .SG_BOOKMARK (the domains do
// not respond), webportfolios.dev (402), Inspirectory and mkdir.directory (directories
// of galleries, not sites), LDS Library (Dribbble and Behance shots) and
// personalsit.es (mostly developer blogs), Rick Creates (rickcreates.com, mirrors FWA
// and Awwwards entries) and Adfolio (behind Vercel's bot checkpoint), Global Web Design
// Awards (mirrors Awwwards' entries and logos), Web Dev Awards, CSS Awards (cssawards.org)
// and WD Awards (403 behind a bot challenge), Website Design Awards (read from Supabase
// client-side), Designs Creme (no site links in the served HTML) and dailyweb.design
// (a parked lander), MegaMegaTypeType (links to single typeface pages, not foundry
// sites), Vev's showcase (404), Eyecandy (403 behind a bot challenge),
// studiodirectory.co (a GoDaddy placeholder), Mega Awwards (mostly paid submissions
// from small local businesses), umanmade, on.design and Scrolltide (shots, templates
// and prompts, not sites), Me, But Online (no new entries since May 2023), UI Coach
// (402), The Vellum (a handful of sample projects) and Personal Site Gallery (tens of
// thousands of mostly developer blogs), Photo Web Designs (a web design agency for
// photographers, not a gallery), Aura++ (a startup launch directory), Headers Club
// (behind a Vercel login), before.click and abtest.design (App Store screenshots and
// A/B test results, not sites), Clonify (a Framer template library), Repaint (website
// examples from small local businesses), Selected Screens and The UI Index
// (their robots.txt bars AI crawlers), WPMade (mostly small local businesses),
// curated.cool (a dormant link list), Kombai Gallery (generated UI designs, not
// sites), Musterlab (deployment disabled), Inspoweb and Pure Sites (behind Vercel's bot
// checkpoint), styleguide.fyi (a coding style guide), Motion Folios (client-rendered),
// Leadership Folios (about 40 design leaders' sites, mostly writing), Webfolios
// (about 60 portfolios, nothing new since January 2025), umeboshi (mostly
// Japanese corporate and small local business sites), Startup Web Designs (the domain
// now serves gambling spam), D1S1 (behind Vercel's bot checkpoint), Shops.Gallery (an
// alphabetical archive of about 3,500 ordinary Shopify stores), WhatPixel (roundups of
// small local business sites), H1 Gallery (startup headlines, not site design),
// Inspireca, Chamjo and UI Land (app screens and UI resources, not sites),
// website-inspiration.com (about 250 sites, mostly small local businesses), SQSP Weekly
// and Wix Studio inspiration (no site links in the served HTML), Landify and Framify (UI kits, not galleries), saaslandings.com (a
// parked lander), UX Collective (uxcollective.io, nine sites), Super, Feather and
// Typedream showcases (mostly Notion-built pages) and Dutch Digital Design (a single
// welcome post), Single-Serving Sites (its robots.txt bars AI crawlers), VICE Awards
// (website-award.com, about 50 Site of the Day winners, mostly personal portfolios),
// Case Study Club (a newsletter of articles), Design Directory (design tools and
// schools, not sites), Collecta (a bookmarking app) and Curation of Curations (a
// directory of galleries and blogs, not sites), Red Dot (its robots.txt bars AI
// crawlers), iF Design Award and dotCOMM Awards (403 behind a bot challenge), The
// Davey Awards (its Gold website winners are mostly small local businesses and law
// offices), Vega Digital Awards (its robots.txt bars AI crawlers), UX Design Awards
// (product and service UX, not websites), Indigo Design Award (its robots.txt disallows
// every crawler), Interactive Media Awards (the domain does not respond), Clio Awards
// (robots.txt asks a 10s crawl delay), D&AD (robots.txt disallows the /search/ its
// archive is read from), The One Show and ADC Awards (oneclub.org's robots.txt
// disallows every crawler), Best Design Awards (bestawards.co.nz, winners' pages
// carry no site links), Deutscher Digital Award (mostly ad campaigns, not sites),
// Swiss Typefaces' and Pangram Pangram's in-use pages (mostly print), Information is
// Beautiful Awards (data visualisations, mostly articles deep inside news sites), A'
// Design Award (winner pages carry no site links), Golden Pin Design Award (mostly
// products and print, links go to designers' Behance pages), ADC Europe (projects
// link only the entrant agency's site), The FWA (winner data loads from /api, which
// robots.txt disallows; the winners feed carries no site links), i-Award Korea
// (robots.txt bars AI crawlers), Danish Digital Award (mostly apps and marketing
// results), Australian Web Awards, AGDA Awards and Netty Awards (robots.txt asks a
// 10s crawl delay), Svenska Designpriset (client-rendered), Hydrogen showcase (about
// 15 stores), Core77 Design Awards (robots.txt bars AI crawlers), ADC Deutschland (its
// archive is news posts), New York Festivals and Kyoorius (their robots.txt bars AI
// crawlers), WebTop100 (about six websites a year, judged on UX and marketing), Premios
// CLAP (winner pages link only the designer, ended in 2025), Dutch Design Awards (design
// of every kind, few websites), Vuoden Huiput (digital winners link case films and
// prototypes, about four a year), Good Design Award Japan (client-rendered, mostly
// products, 429), Laus (project pages link only the entrant studio), Tina, Qwik and
// Cosmic showcases (mostly developer side projects), Netko (its project pages answer 500,
// and its winners list carries no site links), Golden Site (goldensite.ru, client-rendered
// behind its API's credentials), Workspace Digital Awards (nominees are agencies, linked
// through /redirect/, which robots.txt disallows), Spider Awards (two website winners a
// year, no site links), Icelandic Web Awards (svef.is, no winners list), Zlatý středník
// (corporate communications, not websites), Guldägget, Loeries and Kuldmuna (advertising
// campaigns; archive entries carry no site links), Dutch Interactive Awards (its winners
// page is gone), Jekyll showcase (about 50 mostly developer sites), Squarespace examples
// (no site links in the served HTML), Design Nominees' and CSS Light's full submission
// lists (mostly small agencies and local businesses, one network), MUSE Design Awards and
// Are.na channels (robots.txt bars AI crawlers), Web Design File (no new entries since
// about 2017), Rating Runeta (an agency ranking whose paging robots.txt disallows),
// CSS Design Awards' nominees list (the same entries as its website gallery, which
// is already adapted and reaches further back), Stock Design (mostly law, dental and
// salon sites), AGT smartphone design gallery and matome (mostly Japanese corporate
// and small local business sites), PixiJS showcase (mostly games and demos), Medusa
// and PrestaShop showcases (no site links in the served HTML), Webグランプリ (Web Grand
// Prix, award.dmi.jaa.or.jp: about 240 winners since 2013, more than half campaign and
// recruiting pages deep inside large corporate sites), Gulltaggen (a handful of websites a
// year among advertising campaigns), the in-use pages of ABC Dinamo, Grilli Type, Displaay,
// Commercial Type, Colophon, F37, Production Type and Optimo (404), The FWA's
// new sitemap (only its ~38 latest /w/ winners, whose pages render from /api) and its
// legacy archive (legacy.thefwa.com, which hides every outbound link on purpose),
// the Plasmic, Keystatic, GraphCommerce, TresJS and Threlte showcases (about 30, 10
// and 25 sites, mixed with demos and small retailers; mostly demos), the Vev showcase
// (loads again, but no site links in the served HTML), Component Gallery (design
// system docs, mostly subdomains of sites already stored) and ui-feed (live
// components, not sites), Prémios Lusos (the domain now serves a Chinese video site),
// Web Excellence Awards (a parked domain) and Digital Design Awards (now redirects to
// the World Business Awards), Epica Awards, Graphis, Type Directors Club and The Drum
// Awards (403 behind a bot challenge), the Motion and Rive showcases and the Typotheque and
// Fontwerk in-use pages (404), Sharp Type's in-use page (429), and HKDA Global Design
// Awards, CCA Venus, Annual Multimedia, Joseph Binder Award and Creative Circle (the
// domains do not respond), the Shopify Theme Store's "Stores using this theme" (up to
// five stores a theme, mostly small ordinary shops), ADCC Awards, Golden Drum and
// Dexigner (robots.txt asks a 60s, 30s and 60s crawl delay), Love the Work (Cannes
// Lions' archive; robots.txt bars AI crawlers), It's Nice That (articles about creative
// work of every kind, not a site list), Brand Impact Awards (branding projects reported
// in articles) and lookup.design and Landingly (client-rendered), GDUSA's American Web
// Design Awards (no winners since 2021, its gallery behind Vercel's bot checkpoint),
// Museum of the Human Web (computing artifacts, not sites), Liquid Glass Design (UI
// shots and prompts) and Pixelfika (client-rendered), Zlatý klinec (Slovak advertising
// awards; its archive lists campaigns, not sites), changelog.gallery (changelog posts),
// sites.gallery (links to other galleries and shot sites, not to sites), scroll.gallery
// (design resources), startup.gallery (no site links in the served HTML), Prix Numix
// (Quebec's digital creativity awards: installations, podcasts, series and XR, few
// websites), Shaheer Malik's examples (a freelancer's lists of about eight famous
// sites each), Internetics, Ermis Awards and Adwards (advertising awards whose
// winners are campaigns, videos and social posts), Lápiz de Acero (its few website
// winners have no link to the site), SND Best of Digital Design (results in Airtable),
// Schick Toikka in use (client-rendered), the Babylon.js community page (demos),
// divbyzero's SaaS Examples (app screens and emails, not sites), Made with Lovable
// (vibe-coded side projects), BX Museum (brand stories, no site links), Identity
// Designed (branding case studies), the IAB SA Bookmark Awards (winners only in PDFs),
// Awwwards collections (drawn from the same jury submissions Awwwards Nominees reads),
// Media Queries (mediaqueri.es, the domain now holds an unrelated placeholder), Viewport
// Gallery (its API answers a database error), Best Product Sites (times out), Big
// Cartel's examples (about a dozen shops), Top Design King (mostly AI tools and utility
// sites) and the galleries listed on Web Gallery Submission that no longer resolve
// (CSS Based, CSS Loggia, CSS Websites NL, dsgnlv, Strange Fruits), Studio Showcase
// (about 2,450 reviewed submissions, mostly small local businesses and offices; its
// editors' monthly picks are studioeditorspick.js), Studio's customer stories (about 60
// corporate case studies), the ICONIC AWARDS (architecture and interiors), ICAD
// (robots.txt asks a 10s crawl delay), Grafika (its archive bars AI crawlers and
// answers 403), Flat Design (fltdsgn.com, one post linked from its served home page)
// and Hoverstate (the domain does not resolve), Bulma's expo (a few dozen framework
// sites), The Inspiration Grid (its web design category answers 404), Web Creme
// (redirects to CSS Mania), CSS Elite (redirects to the GraphCommerce gallery), the
// .eu Web Awards (about 25 finalists a year, judged on the .eu domain rather than
// design) and The Best Designs, CSS Drive, CSS Flavor and Agency Inspired (no longer
// resolve), 10 Best Design (a ranking of agencies, not sites), eCommerce Showcase
// (an archived copy from 2019), The Drum Roses Awards (advertising campaigns, The Drum's
// archive), Styleboost (down for maintenance), Best Design Korea (design of every kind,
// few websites), iiimg and dbdic (the domains answer 503 or do not respond) and 68design
// (behind a captcha), Go Good Site (the domain does not respond), Uneed (a launch
// directory of tools), Screenlane (redirects to Page Flows, 403), Hyperpixel (the domain
// now redirects to an unrelated site), Designspiration (403 behind a bot challenge) and
// Boring Websites (three site links in the served HTML), Pixlpin (a Cloudflare challenge,
// and app and UI screenshots), Detail (detail.design, small interface decisions), Details
// Matter (micro-interactions on one Framer page), Viewport UI (UI shots from designers on
// X), Varchive (AI news), CSS Gallery (cssrefresh.com, 14 entries, most of them google.com,
// yahoo.com and placeholders), Modulesss (parts cut from sites), the Joomla Showcase
// (community-submitted Joomla sites, not picked for design), Web Design Inspiration
// (webdesign-inspiration.com, 403 behind a bot challenge, its sitemap too), TCD Museum
// (sites built on one vendor's WordPress themes, mostly small Japanese businesses) and the
// Dezeen Awards (architecture, interiors and products, no website category). Abduzeedo and
// the Scottish Design Awards (robots.txt bars AI crawlers), The Design Inspiration (its
// websites category stops in 2018 with empty post bodies, and the blog now carries pharmacy
// spam), Speckyboy (scattered listicles, not a series), the BIMA Awards (agencies and
// campaigns announced in news posts) and the Docusaurus showcase (documentation sites). The Needle Engine
// showcase (now redirects to the home page), Dark Mode List (apps and tools with a dark mode,
// not picked for design), Webby Design (an agency site), Web Design Rankings (an agency
// directory) and Mass-Driver's in-use page (404). getdesign.ai (about 45 sites, mostly
// reposted from Recent and X) and 4db (no new entries since 2014). Tessory (its about
// 1,000 websites mirror Awwwards, Hover States, Recent and Codrops, all read already).
// Bootstrap Expo (about 10 sites, no new entries since 2019), Made with Angular
// (mostly corporate apps, not picked for design), the Aceternity UI and Chakra UI
// showcases (indie AI tools and product apps built on the library), Brands in Motion
// (motion branding projects; its robots.txt bars AI crawlers), Identik (branding
// case studies), UI Garage (closed) and Nicelydone (app screens behind an account).
// Hermes Creative Awards (winners load client-side, mostly marketing collateral), the
// Webflow Awards (about 30 winners and finalists a year, mixed with agencies, partners
// and people), Made in Webflow's API (community cloneables and templates), Made with
// Svelte (mostly apps and side projects), Best CSS Gallery (now casino spam), Designflavr
// (a link page to other galleries), CSS Pick and The Gallery (empty placeholders) and
// unseen.design (a parked lander). SiteInspire's RSS feed answers, but its items link
// only to detail pages behind Vercel's bot checkpoint, and robots.txt bars AI crawlers.
import * as awwwards from "./awwwards.js";
import { techstars, finc, speedrun } from "./accelerators.js";
import * as cssdesignawards from "./cssdesignawards.js";
import * as refero from "./refero.js";
import * as onepagelove from "./onepagelove.js";
import * as curated from "./curated.js";
import * as httpster from "./httpster.js";
import * as cssnectar from "./cssnectar.js";
import * as minimalGallery from "./minimal-gallery.js";
import * as darkmodedesign from "./darkmodedesign.js";
import * as siteofsites from "./siteofsites.js";
import * as admiretheweb from "./admiretheweb.js";
import * as bestwebsitegallery from "./bestwebsitegallery.js";
import * as typewolf from "./typewolf.js";
import * as hoverstates from "./hoverstates.js";
import * as siiimple from "./siiimple.js";
import * as landinglove from "./landinglove.js";
import * as ecommdesign from "./ecommdesign.js";
import * as brutalistwebsites from "./brutalistwebsites.js";
import * as footerdesign from "./footerdesign.js";
import * as mindsparklemag from "./mindsparklemag.js";
import * as deadsimplesites from "./deadsimplesites.js";
import * as landingfolio from "./landingfolio.js";
import * as csswinner from "./csswinner.js";
import * as navbargallery from "./navbargallery.js";
import * as designnominees from "./designnominees.js";
import * as semplice from "./semplice.js";
import * as webdesignclip from "./webdesignclip.js";
import * as csslight from "./csslight.js";
import * as details from "./details.js";
import * as saaspages from "./saaspages.js";
import * as saaslandingpage from "./saaslandingpage.js";
import * as sitesee from "./sitesee.js";
import * as landinggallery from "./landinggallery.js";
import * as cssline from "./cssline.js";
import * as orpetron from "./orpetron.js";
import * as unmatchedstyle from "./unmatchedstyle.js";
import * as a1gallery from "./a1gallery.js";
import * as seesaw from "./seesaw.js";
import * as landingsdev from "./landingsdev.js";
import * as pricingpages from "./pricingpages.js";
import * as typio from "./typio.js";
import * as fourohfours from "./fourohfours.js";
import * as killerportfolio from "./killerportfolio.js";
import * as webinspoo from "./webinspoo.js";
import * as astro from "./astro.js";
import * as gatsby from "./gatsby.js";
import * as nuxt from "./nuxt.js";
import * as lenis from "./lenis.js";
import * as kirby from "./kirby.js";
import * as wordpress from "./wordpress.js";
import * as statamic from "./statamic.js";
import * as muuuuu from "./muuuuu.js";
import * as awwwardshonorable from "./awwwardshonorable.js";
import * as awwwardsnominees from "./awwwardsnominees.js";
import * as csswinnernominees from "./csswinnernominees.js";
import * as wallofportfolios from "./wallofportfolios.js";
import * as osmo from "./osmo.js";
import * as wagtail from "./wagtail.js";
import * as darkdesign from "./darkdesign.js";
import * as io3000 from "./io3000.js";
import * as responsivejp from "./responsivejp.js";
import * as ikesai from "./ikesai.js";
import * as gallereee from "./gallereee.js";
import * as mosaic from "./mosaic.js";
import * as saasui from "./saasui.js";
import * as cursorup from "./cursorup.js";
import * as oneguu from "./1guu.js";
import * as desengs from "./desengs.js";
import * as wpgallery from "./wpgallery.js";
import * as storefolio from "./storefolio.js";
import * as curategallery from "./curategallery.js";
import * as browsingmode from "./browsingmode.js";
import * as herogallery from "./herogallery.js";
import * as threedwebsites from "./threedwebsites.js";
import * as mesh3d from "./mesh3d.js";
import * as klikkentheke from "./klikkentheke.js";
import * as cryptodesignclub from "./cryptodesignclub.js";
import * as choooodoii from "./choooodoii.js";
import * as shopsiteawards from "./shopsiteawards.js";
import * as designforb2b from "./designforb2b.js";
import * as uidesignstudio from "./uidesignstudio.js";
import * as finpantheon from "./finpantheon.js";
import * as landingpagegallery from "./landingpagegallery.js";
import * as justadesignlist from "./justadesignlist.js";
import * as glance from "./glance.js";
import * as tinyblocks from "./tinyblocks.js";
import * as lowww from "./lowww.js";
import * as perfolios from "./perfolios.js";
import * as ogimagegallery from "./ogimagegallery.js";
import * as designdetails from "./designdetails.js";
import * as inspolanding from "./inspolanding.js";
import * as dragdropship from "./dragdropship.js";
import * as sectionswtf from "./sectionswtf.js";
import * as topcssgallery from "./topcssgallery.js";
import * as brik from "./brik.js";
import * as goodwebdesign from "./goodwebdesign.js";
import * as nook from "./nook.js";
import * as brilliantdesign from "./brilliantdesign.js";
import * as designnokoto from "./designnokoto.js";
import * as koreawebdesign from "./koreawebdesign.js";
import * as reeoo from "./reeoo.js";
import * as arche from "./arche.js";
import * as lowwwcarbon from "./lowwwcarbon.js";
import * as framergallery from "./framergallery.js";
import * as bestsaaswebdesigns from "./bestsaaswebdesigns.js";
import * as recent from "./recent.js";
import * as storefront from "./storefront.js";
import * as palate from "./palate.js";
import * as uxportfolios from "./uxportfolios.js";
import * as peekpaper from "./peekpaper.js";
import * as somewhatcreative from "./somewhatcreative.js";
import * as animorio from "./animorio.js";
import * as brutalistgarden from "./brutalistgarden.js";
import * as typelol from "./typelol.js";
import * as typefoundrydirectory from "./typefoundrydirectory.js";
import * as mabtu from "./mabtu.js";
import * as brianlovin from "./brianlovin.js";
import * as catalog from "./catalog.js";
import * as storeinspo from "./storeinspo.js";
import * as uidiscovery from "./uidiscovery.js";
import * as uisections from "./uisections.js";
import * as designatlas from "./designatlas.js";
import * as norrly from "./norrly.js";
import * as studioarchives from "./studioarchives.js";
import * as foliosgallery from "./foliosgallery.js";
import * as ecomgallery from "./ecomgallery.js";
import * as purelanding from "./purelanding.js";
import * as madeonweb from "./madeonweb.js";
import * as lovieawards from "./lovieawards.js";
import * as w3award from "./w3award.js";
import * as communicatorawards from "./communicatorawards.js";
import * as horizoninteractive from "./horizoninteractive.js";
import * as webaward from "./webaward.js";
import * as europeandesign from "./europeandesign.js";
import * as germandesignaward from "./germandesignaward.js";
import * as germanbrandaward from "./germanbrandaward.js";
import * as commarts from "./commarts.js";
import * as gooddesignaustralia from "./gooddesignaustralia.js";
import * as visuelt from "./visuelt.js";
import * as appliedarts from "./appliedarts.js";
import * as tagline from "./tagline.js";
import * as altinorumcek from "./altinorumcek.js";
import * as azevhonlapja from "./azevhonlapja.js";
import * as bigcommerce from "./bigcommerce.js";
import * as woocommerce from "./woocommerce.js";
import * as dtcgallery from "./dtcgallery.js";
import * as flatinspire from "./flatinspire.js";
import * as longlist from "./longlist.js";
import * as bestagencysites from "./bestagencysites.js";
import * as studioeditorspick from "./studioeditorspick.js";
import * as kasou from "./kasou.js";
import * as webdesigninspiration from "./webdesigninspiration.js";
import * as mooistewebsites from "./mooistewebsites.js";
import * as soreiine from "./soreiine.js";
import * as webdesignerdepot from "./webdesignerdepot.js";
import * as s5style from "./s5style.js";
import * as pafolios from "./pafolios.js";
import * as bestfolios from "./bestfolios.js";
import * as cofolios from "./cofolios.js";
import * as fountn from "./fountn.js";
import * as bentogrids from "./bentogrids.js";
import * as delightful from "./delightful.js";
import * as gooddesigngallery from "./gooddesigngallery.js";
import * as swup from "./swup.js";
// Also checked and not adapted: Motion Sites (now AI website prompts and templates, not
// sites), Memorables (its web entries link to the post on X, not the site), Stack Sorted
// (about 100 sites sorted by element, half of them CodePen demos), HTML Inspiration
// (about 40 posts, mostly well-known SaaS home pages) and gallery.jessyin.world
// (creative work of every kind, not websites).
import * as saasframe from "./saasframe.js";
// Also checked and not adapted: Made With Astro (madewithastro.co, mostly small local
// businesses and test pages), Flowing Page (the domain does not resolve), and Sombra,
// swiped., What Ships and GreatStuff.fyi (a gradient tool, a design content feed,
// launch videos from X and a bookmark list, not site galleries).
import * as portfolioproject from "./portfolioproject.js";
// Also checked and not adapted: LP advance (site-advance.info, campaign landing pages deep
// inside corporate sites such as bank app and snack campaign pages), Real Estate Design
// Gallery (re-designgallery.com, condominium sales sites, nothing new since 2021) and
// Selected Site (selected.site, now a link-in-bio builder's promo page for Mac apps).
import * as wowoworks from "./wowoworks.js";
// Also checked and not adapted: Best Restaurant Websites (bestrestaurantwebsites.net, serves
// nothing) and lovely ui (lovelyui.com, UI snippets, not site galleries).
import * as cmsdesign from "./cmsdesign.js";
// Also checked and not adapted: WowCSS, Cart Craze, Folio Focus and CSS Bag (no new
// entries in years), CSS Showcases and layout.gallery (placeholder pages), Call to
// Inspiration (its sitemap lists UI component categories, not sites) and the
// curtains.js showcase (a handful of sites).
import * as awwwardsdirectory from "./awwwardsdirectory.js";
import * as awwwardscategories from "./awwwardscategories.js";
// Also checked and not adapted: Framer Experts (about 100 partners in the served HTML,
// mostly small marketing agencies), TinaCMS showcase (about 20 sites), designsystems.surf
// (design-system docs), Trend List (graphic design images, not sites), Webframe (archived),
// Webstar Festival (the domain now hosts an article farm), Premio iBest and Křišťálová Lupa
// (popularity awards for brands and services, not design) and webawards.ie (parked).
// Also checked and not adapted: Websites That Win (a consultant's site, not a gallery),
// nicesites.co (an agency site), Trove and Reference (moodboard apps) and Spotted in Prod
// (iOS app details).
import * as webflowenterprise from "./webflowenterprise.js";
import * as designdobrasil from "./designdobrasil.js";
import * as fortyeightgallery from "./48gallery.js";
import * as allwebsites from "./allwebsites.js";
import * as aidesigner from "./aidesigner.js";
import * as hallointer from "./hallointer.js";
import * as theindex from "./theindex.js";
import * as theresponsive from "./theresponsive.js";
import * as tailwind from "./tailwind.js";
import * as creativetable from "./creativetable.js";
import * as webavantgardes from "./webavantgardes.js";
import * as refto from "./refto.js";
import * as awesomeportfolios from "./awesomeportfolios.js";
import * as ctagallery from "./ctagallery.js";
import * as pagedone from "./pagedone.js";
import * as portfolioideas from "./portfolioideas.js";
import * as webdesktops from "./webdesktops.js";
import * as headlessclub from "./headlessclub.js";
import * as designerportfolios from "./designerportfolios.js";
import * as sankou from "./sankou.js";
import * as bestofswissweb from "./bestofswissweb.js";
import * as partsdesign from "./partsdesign.js";
import * as web81 from "./81web.js";
import * as webdesignjournal from "./webdesignjournal.js";
import * as cartcraze from "./cartcraze.js";
import * as designmunk from "./designmunk.js";
import * as websitedesignawards from "./websitedesignawards.js";
import * as nocodesupply from "./nocodesupply.js";
import * as webdesigngarden from "./webdesigngarden.js";
import * as webcity from "./webcity.js";
import * as dokle from "./dokle.js";
import * as ilovecreatives from "./ilovecreatives.js";
import * as vibrantdesign from "./vibrantdesign.js";
import * as japanwdg from "./japanwdg.js";
import * as katapick from "./katapick.js";
import * as museumofwebsites from "./museumofwebsites.js";
import * as madeontilda from "./madeontilda.js";
import * as reffit from "./reffit.js";
import * as noiced from "./noiced.js";
import * as thecolophon from "./thecolophon.js";
import * as leadershipfolios from "./leadershipfolios.js";
import * as uiuxshowcase from "./uiuxshowcase.js";
// pretzel.design (Shahi's hand-saved collection, about 260 live sites in its /websites
// section, read from the flight data of its server-rendered category and tag views) is
// adapted (pretzel.js); its "Load more" reads /api/items, which robots.txt disallows.
// Also checked and not adapted: Codrops Webzibition (still 403 behind a bot challenge)
// and Gemfolio (gemfolio.vercel.app, its home page answers 500).
import * as pretzel from "./pretzel.js";
// Capinspo (capinspo.com, Bureau Capcap's archive of 66 studio and portfolio sites,
// read in one fetch from the home page's __INITIAL_DATA__) is adapted (capinspo.js).
// Also checked and not adapted: Astonishing Awards (client-rendered, no site links in
// the served HTML), Top Design King and WebsURL (one network of paid submissions,
// mostly small businesses and AI tools; Top Design King's robots.txt answers 403),
// Pixlpin (robots.txt behind a Cloudflare challenge; app screens and shots), Cool
// Site of the Day (now a placeholder app) and Wiredlayer ("coming soon").
import * as capinspo from "./capinspo.js";
// BestPortfolio (bestportfolio.in, about 280 editor-reviewed product and UX designer
// portfolios, read from its sitemap newest first, one page per new portfolio) is
// adapted (bestportfolio.js). Also checked and not adapted: Pure Sites (puresites.art)
// and D1S1's studio directory (behind Vercel's bot checkpoint), Week of the Website
// (a Squarespace agency's own work), Kage (UI screens, already checked) and
// designeng.tools (a directory of tools and galleries already checked).
import * as bestportfolio from "./bestportfolio.js";
// Web Award Korea (i-award.or.kr, KIPFA's yearly website award, about 210 grand and
// excellence winners a year, read from its winners pages, one evaluation page per new
// winner) is adapted (webawardkorea.js). Its i-AWARD siblings (Smart App, AI Service,
// Internet Eco, Social) judge apps, services and social channels, not websites, and
// are not read. Also checked again: Tessory (already recorded) and Looks Like Good
// Design (lookslikegooddesign.com, branding, illustration and product work, no
// websites).
import * as webawardkorea from "./webawardkorea.js";
// loadmo.re (Kim Lê Boutin's curated archive of distinctive mobile websites since
// 2021, about 385 posts, read newest first from its archive pages, one post page per
// new post, spaced by its robots.txt Crawl-delay of 10 seconds) is adapted
// (loadmore.js). Also checked and not adapted: Trove and Reference (moodboard apps),
// Eyecannndy and PageCrush (403 behind a bot challenge), TypeInspire (its WordPress
// answers 500) and Seojack Upvote (sites "discovered by AI", not picked by a person).
import * as loadmore from "./loadmore.js";
// MUSIC WEB CLIPS (musicwebclips.net, a Japanese gallery of band, artist and music web
// design since 2016, about 5,400 picks, read newest first from its paged home page,
// whose cards link straight to the site; release pages deep inside a label's site are
// skipped, every site tagged Music) is adapted (musicwebclips.js). Also checked and not
// adapted: Mobile-first Design Gallery (mf-design-gallery.studio.site, client-rendered
// on STUDIO, no site links in the served HTML), Flat UI Design Trends (flattrendz.com,
// now serves vetted.design, already checked), WebGraph gallery (webgraph.gallery, does
// not respond) and Minimal Exhibit (minimalexhibit.com, its WordPress answers 500).
import * as musicwebclips from "./musicwebclips.js";
// Inspo (inspomcp.dev, Together AI's open-source archive of about 830 real production
// sites for coding agents, proposed by hand and checked capture by capture, read from
// its sitemap newest first, one /sites/<slug> page fetched per new site for its link,
// name and industry tags) is adapted (inspo.js).
import * as inspo from "./inspo.js";
// Fonts In Use (fontsinuse.com, the archive of typographic design kept since 2010: the
// roughly 1,000 Staff Picks of its Web format, read newest first, one use page per new
// pick, the site being the outside link whose domain matches the use's name, spaced by
// its robots.txt Crawl-delay of 10 seconds) is adapted (fontsinuse.js); its other 5,000
// web uses take any moderated submission and are not read. Also checked and not
// adapted: 4M Designers' web design inspiration (4mdesigners.com/web-design-inspiration,
// about 6,700 entries all imported on one day in February 2022 and none since, whose
// categories and entries copy SiteInspire's), UXUI Monster (uxui.monster, the domain
// does not resolve) and GLAMi (the museum web awards, a handful of website winners a
// year, none listed after 2021).
import * as fontsinuse from "./fontsinuse.js";
// WeDirectory (we.directory, a directory of about 14,000 submitted creative and cultural
// websites: only its two picks made for the site's design, Project of the Week, about 50
// weekly picks since August 2026, and the Best Websites Award's 100 shortlisted and
// longlisted winners a year from 2025, each read in one fetch from the page's flight
// data) is adapted (wedirectory.js); the directory itself, /browse and its category
// pages are not read, since its editors' "curated" grade rates the profile (Instagram
// pages and marketplaces among the top grade), not the site's design. Also checked and
// not adapted: cur8d.club (about a dozen designers' portfolios in the served HTML),
// H1 Gallery (h1gallery.com, marketing headlines, not sites) and the Museum of the
// Human Web (museum.parallel.ai, an exhibit of web history, not live sites).
import * as wedirectory from "./wedirectory.js";
// Agency Gallery (agencygallery.com, Velox Themes' library of about 290 hand-reviewed
// agency websites, added weekly since February 2026, all read in one fetch from its
// /llms-full.txt) is adapted (agencygallery.js); it sells sponsored placement and states
// no design criteria, so it keeps the normal quality bar. Also checked and not adapted:
// WEB GEMS 1000 (wulinjun007.github.io/web-gems-1000, a list of 1,000 sites published
// on GitHub Pages in one push in December 2026, its studio picks largely copied from
// Best Website Gallery's and Httpster's, the rest creative-coding demos, Google
// experiments and GitHub repositories), UIArchives (uiarchives.com, component and
// interaction videos and a resource directory, not sites), UISwipe (403) and
// Inspirizone (the domain does not resolve).
import * as agencygallery from "./agencygallery.js";
// Also checked and not adapted: UIZZE, Gummble and Flownato (app screens and flows, not
// websites), gallery.design (a kitchen showroom) and webdesignawards.net (a landing page
// for the A' Design Award, already checked).
// Also checked and not adapted: Flowradar's Webflow inspiration (about 85 sites behind
// its own link.flowradar.com redirects), Flowout's "best Webflow websites" (no site links
// in the served HTML) and Hoverstate (hoverstate.design still does not resolve).
// Also checked and not adapted: URAGAWA (still 401; its new uragawa.work domain redirects
// to the old address), WebAnatomy's "best landing pages" (an SEO agency's conversion
// scores, no outbound site links), Scaling DevTools' landing page directory (robots.txt
// bars AI crawlers), ThemesMotion's Best Sites (a template shop, client-rendered),
// awesome-web-prompts (AI prompts, not sites) and awwweasome-websites (about 100 links,
// mostly reposted from other galleries with their ?ref= tags, last added to in March
// 2025). pixelvault.design now belongs to a Tennessee web design agency.
// Also checked and not adapted: SiteThis (its robots.txt bars AI crawlers), Web Awards UA
// (webawards.com.ua, a national contest of entrant-submitted sites in industry
// nominations, mostly local companies and shops), webdesign.org's Site of the Day (its
// archive pages are empty), Readymag's portfolio page (images only, no site links), the
// creative-portfolios GitHub list (iRaul/creative-portfolios, down to 12 sites, its older
// full list frozen since 2019) and taste-index (a list of galleries already read).
// Also checked and not adapted: The Headless Club (about 125 headless commerce stores, no
// new entries since November 2023), Branding Website (brand identity projects, not
// sites), WonderList (Figma website templates), The Animated Web (CodePen demos and
// animation posts, nothing new since 2021), nextjs.design (a directory of Next.js dev
// tools), LandingHero (landing-page-design-examples.vercel.app, a handful of links),
// CSSDSGN (the domain does not respond), and Well Designed Sites, W3design, Showcase
// Supply and Fonts in the Wild (403 behind a bot challenge).
// Also checked and not adapted: Design Sphere (designsphere.xyz, a client-rendered shell
// of "design narratives"), PageInspo (UI patterns, no site links in the HTML), Design
// Excellence Awards (webdesignawards.co, a Base44 app with no site links), onlyfolios.com
// (a GoDaddy builder page) and websites.fyi (an empty page).
// Also checked and not adapted: HUMANS (humans.fyi, the domain does not resolve) and
// freshdesign.io (serves an empty page).
// Also checked and not adapted: the Ycode showcase (Vercel's bot checkpoint answers 429),
// Dora's showcase (dora.run, does not respond), the Nordcraft (formerly toddle) and
// Readymag inspiration pages (404), the Taxi.js and Highway home pages (no showcase, a
// handful of links), Unbounce's landing page examples (403), Design Licks (now redirects
// to a local marketing agency), thelist.design (a client-rendered Base44 app),
// applanding.page and landing.page (a single outbound link) and websiteofstuff.com (now
// casino spam).
// Also checked and not adapted (from Dezi's design-inspiration directory): Best in Web3,
// mnmm.xyz, Nice Folios, wellmade.fyi, rwdb.kr and design.web-hon.com (the domains do not
// respond), wdawards.com, dmdev.it, Design Everywhere and Mekikiki (403) and Design
// Reviewed (HTTP 520).
// Also checked and not adapted: Motion Folios (client-rendered on Divhunt, its portfolio
// and studio lists load from the builder's API), Leadership Folios (about 35 annotated
// portfolios of design leaders), AI Website Gallery (sites made with AI builders, mostly
// small German local businesses), Launchscene (product launch videos, not sites),
// Pixelvault (403 behind a bot challenge), the Fontshare and Future Fonts in-use pages
// (client-rendered), Velvetyne's (redirects to a single post), the in-use pages of Lineto,
// 205TF, Collletttivo, Dharma Type, Atipo, Newglyph, Ohno, Letters from Sweden and
// Tightype, and the Breakdance, Netlify, Duda and Theatre.js showcases (404).
// Also checked and not adapted: Best Design Awards (bestawards.co.nz, its robots.txt bars
// AI crawlers), Owwly (robots.txt disallows /feed), CloneAny's gallery (clones of
// CloneAny's own demo pages), the AIGA Design Archives (403 behind a bot challenge), the
// RGD Awards (branding and in-house categories, no websites), LeadAwards (no edition
// since 2019), Made With GSAP (JavaScript effects, not sites), and Tokyo Interactive Ad
// Awards and ADC*E (the domains do not respond).
// Also checked and not adapted: saas.design (robots.txt disallows every crawler), Made in
// Figma Sites (madein.figma.site, about 15 sites rendered client-side), Kopf & Stift's
// "besten Webseiten" post (a German agency's list, about 55 linked sites), the Hygraph and
// Payload showcases (a handful of customer sites), Unsection (now 403 behind a bot
// challenge, its sitemap too), AI Goodies' portfolio collection (one newsletter post of 15
// portfolios), Thanor (a blog, no gallery), saasdesign.io (a parked lander), Websites That
// Work and Baked (agency sites, not galleries) and DesignBookmark (a directory of tools).
// Also checked and not adapted: MarCom and AVA Digital Awards (AMCP's programmes, like
// Hermes: marketing collateral, winners listed on enter.amcpros.com), Swiper's home page
// (its outbound links are sponsors, many of them casinos), Design Vault (now redirects to
// Screens Design, app screens), Savee and Cosmos (moodboard apps), TypeRoom (typography
// articles), Inspiration Hut (now a font shop), Sites That Slap (a Leeds agency), the
// Silverstripe, UIkit, Expression Engine, Foundation, htmx, Saleor, Carrd, Softr, Dorik,
// Umso and PageCloud showcases (no site links in the served HTML, 403 or 404), the
// Contentful customers page (429), the NaN, Bold Monday and Fontfabric in-use pages (404),
// and design.gallery, web.gallery, designhunt.co, siteset.co, websitesthatsell.com,
// landingpagesgallery.com and websitefolio.com (parked landers).
// Also checked and not adapted: the Relume showcase (relume.ai/showcase, about 185 sites
// built with Relume, mostly small local businesses, freelancers' portfolios and webflow.io
// staging builds), Mobbin Sites (robots.txt bars AI agents from all but its marketing
// pages, and the served page carries no site links), Kopf & Stift's list (now headed
// "320+", it still links about 55 sites, mostly local businesses), Magazine du Webdesign
// (a dormant blog whose served pages link to a casino), Zrzut.pl (a parked domain for
// sale), Carbonmade's showcase (a handful of links), Locomotive's work page and Theodore
// HQ (studio sites, not galleries), and Flowjam, FrameThrower and Made with Vibe (launch
// videos, film references and a vibe-coding course, not site galleries).
// Also checked and not adapted: a-fresh.website (a Vercel bot checkpoint answers 429),
// Boring Websites (boringwebsites.info, serves an empty shell), Motion Sites (motionsites.ai,
// no site links in the served HTML), Interface Index (a handful of outbound links), Eye
// Cannndy (403), Super's showcase (Notion-built sites, mostly docs and personal pages),
// Showit's showcase (no site links in the served HTML, robots.txt asks a 10s crawl delay)
// and Godly (now redirects to Recent, already adapted).
// Also checked and not adapted: Italian Web Gallery (italianwebgallery.it, no new entries
// since December 2013), Online Design Awards (design of every kind: calendars, stamps and
// products, few websites), Dossier Design, designcollection.jp and Crafted by Love (the
// domains do not respond or sit behind a challenge), rhooo.com, websites.fyi and CSS Glance
// (parked or for sale), refs.gallery, curated.supply and Web Designer News (behind Vercel's
// bot checkpoint), Hoverstate's hoverstate.design (does not respond), Best Website Gallery's
// "Latest links" (developer tools, not sites), Pattern Club, Substratum, TYPE01, Ripplix,
// SearchSystem and Visuelle (patterns, image tools, typography and graphic design, not site
// galleries), cmd+shift design (a reCAPTCHA wall), and the Vercel, Shopware, Sanity and
// Webiny customer pages (a handful of corporate case studies).
// Also checked and not adapted (from the Inspirectory, mkdir.directory, Curation of
// Curations, Web Gallery Submission and designresourc.es directories and the
// awesome-design lists): Nice One I Like (niceoneilike.com, about 2,500 sites, no new
// entries since July 2022), BeautifulPress (WordPress sites, mostly small local
// businesses, with hosting affiliate links), Blog Design Heroes (dormant, a sibling of
// CartFrenzy and Folio Focus), TypeInspire (a WordPress error page), Digital Design Days'
// award (award.ddd.it now redirects to the conference site), Capslock Design (now a
// studio site), Meet the Creatives and Design Disciplin (interviews and a newsletter),
// Creative Portfolios and Creative Ad Awards (the domains do not respond), linear.style
// (a single style reference), inspo.site (a waitlist page), gallery.design and
// nice.design (unrelated businesses) and Retrobox (an empty shell).
// Also checked and not adapted: Motion Folios (motion designers' portfolios, rendered
// in the browser from a Divhunt API, no site links in the served HTML), Vuoden Huiput
// (Grafia's Finnish design awards: about 30 website entries across all its years, its
// work API answers 403), Viewport Gallery (its script bundle is gone), Interface Index
// (B2B and desktop interface elements, not sites) and Leadership Folios (annotated
// design-leadership portfolios, a handful of links). Pure Sites, Inspoweb, A Fresh
// Website, Good Cart, refs.gallery, curated.supply, Web Designer News, Saaspo and
// SiteInspire still answer with Vercel's bot checkpoint, Lapa Ninja, Land-book,
// Maxibestof, Web Design Inspiration, DesignRush and Web Design Museum with Cloudflare's,
// and Styleboost and Best Product Sites do not respond.
// Also checked and not adapted (from toools.design's list, designbookmark's 347 sites,
// French, Spanish and Japanese roundups and gallery submission lists): Nikolai Bain's
// examples (a Webflow freelancer's B2B SaaS page examples, about 80 distinct sites),
// Colorlib's "best <industry> websites" posts (a theme vendor's listicles, mostly
// locksmiths, car washes and other small local businesses), Best Websites Around the
// World (CSS Boutique's nominees, mostly small businesses), Cssfox (no new entries since
// 2024), Vetted Design (formerly Flat Trendz, dormant), Website Awards and djangosites.org
// (403 behind a bot challenge) and Creative and Link, CMS Designs, Drupal Museum, We Love
// CMSMS and Website Launchpad (the domains do not respond or answer 5xx).

// Also checked and not adapted: Developer Portfolios (github.com/emmabostian/
// developer-portfolios, about 2,100 portfolios added by open pull request with no
// editorial pick, mostly students' vercel.app and github.io pages), MadeWithVibe
// (vibe-coded apps, not picked for design) and VisualPH (the domain does not resolve).
// Also checked and not adapted: Webguru Awards (webguruawards.com, about 4,700 paid
// submissions of which about 4,400 are listed as winners, jury scores near 8 for nearly
// all), CSS Reel (robots.txt bars ClaudeBot and anthropic-ai, and its home page links
// casinos), and the GitHub lists awesome-personal-websites (logancyang, dormant since
// 2020), awesome-dev-websites (christopherkade, dormant since 2021), awesome-landing-page
// (nordicgiant2, page templates) and awesome-vibe-coding-websites (AI-generated templates).
// SANKOU!, earlier set aside as mostly recruiting subpages, is adapted (sankou.js): about
// three in four of its cards link to a site's home page and about one in fifteen to a
// recruiting page.
// Best of Swiss Web, earlier set aside as client-rendered, is adapted (bestofswissweb.js):
// its Hall of Fame cards come from one JSON file a year.
// Parts., earlier set aside as mostly Japanese corporate and small local business sites,
// is adapted (partsdesign.js): a read of all its 470 or so cards shows mostly Japanese
// B2B SaaS and product sites, with few small local businesses.
// 81-web.com, earlier set aside as client-rendered, is adapted (81web.js): its gallery
// comes from a same-origin JSON endpoint, /api/toppage_v2.
// webdesign-journal.de, earlier set aside for having no site links in the served HTML,
// is adapted (webdesignjournal.js): its gallery entries, with their site links, come
// from WordPress's REST API (/wp-json/wp/v2/astra-portfolio).
// Cart Craze is adapted (cartcraze.js). Also checked and not adapted this run: the Bricks
// showcase, whose entries and site links come from WordPress's REST API (/wp-json/wp/v2/website)
// and detail pages but are mostly small local businesses (a DPF cleaner, a burger chain, a
// logistics firm); The Gallery's REST API (31 projects, mostly marketing activations); the
// Webby winners' galleries (still read from /api/, which robots.txt disallows); Super's
// showcase (Notion-built pages, already set aside); Webcreme (now redirects to CSSMania);
// darkmodelist.com (an affiliate list of a few AI tools).
// Also checked and not adapted: SoDA's awards (sodaspeaks.com, robots.txt bars ClaudeBot
// and anthropic-ai), the Webby Awards' winners sitemap (people's profile pages only; the
// winners galleries still render client-side), Squarestash and Alvaro Trigo's blog
// (listicles and fullPage.js demos) and NAVS (navs.site, now a directory of AI tools).
// Also checked and not adapted: ThemesMotion's Best Sites (themesmotion.com, about 30
// sites, robots.txt bars ClaudeBot and anthropic-ai), CSS Revue (cssrevue.cz, about 580
// Czech sites, nearly all added around 2010), Hezké Weby (hezkeweby.cz, an agency's
// blog of roundups, not a gallery) and SkvěléStránky (skvelestranky.cz, the domain does
// not resolve).
// Also checked and not adapted: BAKUup (bakuup.com, about 1,530 Japanese picks, mostly
// corporate, recruiting and small local business sites such as clinics and nurseries,
// about six new entries since mid-2025; its REST API answers 403), LADAWARDS
// (ladawards.org, the Latin American Design Awards: a client-rendered winners gallery
// across every discipline, with only two small website categories), Modern Websites
// (modernwebsites.design, a UK agency, not a gallery), Docodoor's link collection (a
// Japanese agency's partner links), aifer.jp's web design collection (403), detail.design
// (interface details, a handful of outbound links), art-directed.com (a product imagery
// service), and the SvelteKit (now redirects to svelte.dev's home page) and Spline (404)
// showcases.

// DesignMunk, earlier set aside for having no outbound site links, is adapted
// (designmunk.js): the redesigned site links each entry, and its entries, with their
// site links, come from WordPress's REST API (/wp-json/wp/v2/posts). Also checked and
// not adapted this run: WebsiteAwards.es (Spanish-language web awards; robots.txt bars
// ClaudeBot and GPTBot), Codrops (its feed answers, but robots.txt bars ClaudeBot and
// anthropic-ai, and its pages answer 403), webjangi.com (mostly Korean corporate,
// university and public-sector sites), designrefs.com (robots.txt bars AI crawlers),
// designus.io (does not respond), LP幹事 (lp-kanji.com, an agency-matching service),
// Kopf und Stift's 50 schönste Webseiten (one designer's list of about 50, mostly trades,
// law firms and practices), Frontend Horse (articles on creative techniques, not a site
// list) and the GSAP showcase (still a handful of sites in the served HTML).

// Website Design Awards, earlier set aside as read from Supabase client-side, is adapted
// (websitedesignawards.js): its pages are now server-rendered, and each month's archive
// page carries that month's winners, with their site links, in its route data.
// Also checked and not adapted this run: frames.gallery (a master's thesis project, a few
// dozen picks, many of them app screens), LandingPicks (its /api/getPosts answers 503),
// siteu.io (no site links in the served HTML), Astonishing Awards (still client-rendered),
// oolala.space (a handful of landing pages) and Call to Inspiration (UI components, not sites).
// No-Code Supply Co. is adapted (nocodesupply.js): its HTML listing pages through ?page=, which its
// robots.txt disallows, so its Website items are read from the public Sanity dataset
// behind the site.
// Also checked and not adapted: SaaS Interface (saasinterface.com, in-app screens behind
// a paywall; its pages are screen types, with no per-product page or site link), Darktheme
// Club (darktheme.club, about 200 self-submitted personal blogs and hobby pages), 512KB Club
// (lightweight sites, not picked for design), Lazyweb (an agent-analytics product, not a
// gallery), Layers (layers.to, designers' shots and profiles), Flowbase (Webflow components
// and templates), Cosmos (cosmos.so, saved images, not site links), and the DatoCMS and
// Commerce Layer customer pages (no customer site links in the served HTML).
// Also checked and not adapted: refs.gallery again (its pages still sit behind Vercel's bot
// checkpoint; /feed.xml answers, but its 50 items link only to refs.gallery/projects pages,
// and the Sanity dataset its images come from, project vs7hn6ue, is private), LandingPicks
// again (/api/getPosts still answers 503), Unicorn Studio (the showcase is gone; /inspiration
// lists effect templates to remix, not sites), Landingly (landing pages sold with Figma
// templates, client-rendered), nilbuild/awesome-minimal-sites (a GitHub list of about 30
// sites, untouched since February 2025), Notefolio (a Korean community of creative work of
// every kind, not sites), 60fps.design (iOS app animations), AI Website Gallery
// (aiwebsitegallery.com, AI-generated designs and concepts) and 99designs inspiration
// (community contest entries and concepts, not real sites).
// Also checked and not adapted: sps collection (spscollection.com, about 3,300 Japanese sites
// picked for their phone layout, mostly everyday corporate and municipal pages, untouched since
// August 2023), Tau Magazine (tau-magazine.com, untouched since April 2020), gooddesignweb.com,
// dailywebdesign.com (週刊ウェブデザイン) and navnav.co (now casino, betting and lottery affiliate
// pages), マネるデザイン研究所 (maneru-design-lab.net, robots.txt bars ClaudeBot and anthropic-ai),
// Pixpa examples (photographers' pages on pixpa.com subdomains, a shared host), Format customers
// (no customer site links in the served HTML), Design Vault (designvault.io, app UI, now folded
// into screensdesign.com), the Unicorn Platform showcase (small indie SaaS pages built from its
// templates), the Webstudio and SolidJS showcases (403 to plain requests), and Swiper, Flickity and
// ScrollMagic (no showcase; Swiper's sponsor links are casinos and follower shops, the others a
// handful of old sites).
// Web Design Garden is adapted (webdesigngarden.js), though it was once passed over for its
// recruiting and campaign subpages: those are skipped, which still leaves about 1,030 of its
// 1,500 entries, and it is updated daily. Also checked and not adapted: AGT smartphone design
// (phone layouts, untouched since April 2021), Muse Creative Awards (robots.txt bars
// ClaudeBot), Creativepool and Nicheloom (403 behind a bot challenge),
// commerce.cool (a parked domain), CSS Reel (now casino affiliate pages), Minimal Exhibit
// (a WordPress error page) and Hoverstate (its TLS handshake still fails).
// WebCity (webcity.design, about 120 sites one designer picks, read through its category
// and site pages) is adapted (webcity.js). Also checked and not adapted: Photo Web Designs
// (photowebdesigns.com, a web design agency for photographers, not a gallery).
// Dokle (dokle.design, a design magazine's write-ups of about 155 sites, read from its
// sitemap) is adapted (dokle.js). Also checked and not adapted: Font League (sites
// admitted mechanically from Show HN and the YC directory), ping.design (36 well-known
// sites), Upslide Inspire (mostly Dribbble shots, X posts and fonts), Design Everywhere
// and Web Awards UK (403 behind a bot challenge), ui.live (a client-rendered sharing
// network), Motion Web Awards and Noticed Sites (a handful of winners so far) and
// Teasertrack (a mirror of Awwwards' Sites of the Day), Real Good Sites and Stack Sorted
// (client-rendered), Super's showcase (mostly Notion pages on super.site subdomains)
// and UI Land (app UI screens, not sites).
// Internet Gems (ilovecreatives.com/internet-gem-websites, about 1,990 sites a creative
// school writes up one a post, read from its sitemap) is adapted (ilovecreatives.js).
// Also checked and not adapted: DezignHunt (a directory of design tools; its
// Inspiration category lists galleries already checked), The Base (thebase.design,
// design assets), Highlights (an illustration library), Spectrums (vector shapes) and
// cssheroes.com, bestportfolios.com and webbiest.com (parked domains).
// Vibrant Design (vibrant.design, a daily pick of websites and sections since October
// 2026, about 180, read from its sitemap) is adapted (vibrantdesign.js).
// Also checked and not adapted: Creatsly (robots.txt bars ClaudeBot), Fuggeen's
// references (about 30 famous architecture firms' sites on one page), Sponge
// (spng.space, part of a link network), DesignCrowd's web design gallery (a design
// contest marketplace's entries), Betwn Studios (a no-code agency, not a gallery),
// Jessy In's gallery (client-rendered, creative work of every kind), navbar.design
// (navigation bars, not sites) and Ordinary Websites (local businesses by design).
// Japan Web Design Gallery (japan.2-wg.com, about 1,920 Japanese sites, paged; once
// skipped for a 10-second crawl delay robots.txt no longer asks) is adapted
// (japanwdg.js). Also checked and not adapted: Leadership Folios (again, mostly
// writing), Kisto (motion design, not sites), OGFolio (marked noindex, image tiles
// whose links go to its sister site Toolfolio), Spin Awards and Golden Arrow (no
// response) and i-Award, Best Design Korea and 4db (again, see above).
// Katapick (katapick.com, three Japanese and overseas picks a day, 184 sites, read
// from its /llms.txt; picks deep inside a larger site skipped) is adapted
// (katapick.js). Also checked and not adapted: Mozaika (product UI screens for
// AI agents, client-rendered), Codrops Webzibition (403), Snapped, inspo.design,
// Oh That's Nice and Design Fridge's archive (no response), webspo.io (an empty
// page) and Legit AF Web Awards (one page of about 100 well-known sites and web
// tools).
// Also checked and not adapted: twdc (twdc.design, about 317 Taiwanese sites, but
// client-rendered and read from Supabase in the browser, as Website Design Awards was
// set aside for), Desigeist (illustration and branding picks, not sites),
// inspovault.com (for sale), NajlepszeWWW (403), the Next.js showcase (a dozen big
// brands), Homepage Helden's list (an agency article), WP-Search (ranked by views, not
// curated), remember.style (style demos), goodcart.design (Vercel's bot checkpoint),
// Spotted in Prod (iOS screens), uiiiuiii.com (now AI news), Design Jungle (a
// magazine), webinteractions.gallery (deployment gone) and Re:collection (print).
// Also checked and not adapted: div.gallery, uxsnaps.com (Vercel's bot checkpoint) and
// deck.gallery (a Cloudflare challenge), Brutal Gallery (brutal-gallery.framer.website, a
// Framer template's demo content), UXD (userexperienced.com, now for sale), OXYS's monthly
// Top 8 (studiooxys.com/top-design, Awwwards Sites of the Day, already read), Keevee's
// inspiration (an empty page) and Really Good Designs (listicles), the PlayCanvas Explore
// and React Three Fiber example pages (games and demos, not sites), Motion's showcase
// (404), plagio.dev (advice posts, no site links) and murad.gg (a coming-soon page). The
// relaunched FWA still renders winners' site links from /api, which robots.txt disallows.
// Also checked and not adapted: Readymag Websites of the Year (about 20 nominees a year,
// mostly Readymag-built portfolios, rendered from Supabase by a client widget; the yearly
// blog posts link only the three winners), refs.gallery again (pages and llm.txt still
// answer 429 from Vercel's bot checkpoint; its sitemap holds project slugs, not site
// addresses), Hoverstate (www.hoverstate.design, the domain registration has expired),
// Zrzut.pl (parked), Global Web Awards (a Cloudflare challenge), AA13 (a French art and
// design blog), Resurf, Pushkeen.ai and CoolCuration (a bookmark app, push notifications,
// gift guides), uwarp.design and Usetools.Design (tool directories), Numiko's museum
// websites (an agency article) and ShopThemeDetector (stores matched to Shopify themes).
// Also checked and not adapted: Website Motive (websitemotive.com, about 994 stores with
// tech-stack breakdowns, a copy of ecomm.design: all 12 sampled stores have an
// ecomm.design page), Memorables again (works link to the creators' posts on X, not the
// sites), Cool Site of the Day (an unfinished Lovable app), Curations Supply (a directory
// of curations), Motionimo (motion clips), sartimo's awesome-non-bullshit-websites (about
// 15 homepages without CSS or JavaScript) and Museums and the Web's Best of the Web (404).
// Museum of Websites (museumofwebsites.com, about 1,760 sites one designer picked for
// their visual design, read from its /website-gallery.json; political entries and
// picks deep inside a larger site skipped) is adapted (museumofwebsites.js). Also
// checked and not adapted: Made with Vue.js (mostly UI libraries, components and
// apps, like Made with Svelte), Design made in Germany (designmadeingermany.de, a
// German design prize; its website gallery loads from /ajax/, which robots.txt
// disallows),
// Blank (useblank.design, a React component kit), doingcoolstuff.xyz (404), Niice
// (now a brand portal), UI Movement (redirects to Page Flows, 403) and Pttrns
// (mobile app screens).
// Also checked and not adapted: Viewport UI (viewportui.com, UI shots and motion studies
// posted on X), Details Matter (detailsmatter.framer.website, micro-interaction videos),
// Interface Index (B2B and desktop interface elements), Made with Lovable (about 600
// vibe-coded apps, mostly on lovable.app subdomains), SiteBuilderReport's inspiration
// (a site-builder affiliate's example lists, mostly small businesses and personal pages
// on Squarespace and Wix), UI Notes (uinotes.com, Chinese app screens) and the Eagle
// and Seeseed inspiration directories (links to galleries already read or checked).
// Also checked and not adapted: UI Coach's award-winning gallery (uicoach.io, its
// deployment is disabled), Weblist (weblist.framer.website, a Framer template's demo
// content), Best Design Korea (bestdesignkorea.com, product, architecture and art from
// the A' Design Award, not websites), Love vs Design (a Cloudflare challenge), Inspo AI
// (inspoai.io, behind Vercel's bot checkpoint), The Best Designs (thebestdesigns.com),
// Commerce Cream and De Design The Web (no response), and Gendai Design again (its
// newest entries and sitemap date from October 2023).
// Made on Tilda (tilda.cc/madeontilda, about 780 users' sites Tilda's designers picked,
// read from the gallery's JSON API on mot.tildacdn.com; picks on tilda.ws and deep
// inside a larger site skipped) is adapted (madeontilda.js). Also checked and not
// adapted: SaaS Websites (saaswebsites.com), Inspiration Feed, Hey Designer and The
// Dots (403 behind a bot challenge), Sidebar (sidebar.io, five design articles a
// weekday, not sites), Hype4 Academy (now SquarePlanet's design courses), CSS Remix
// (cssremix.com, now a guide to CSS frameworks), Dora (dora.run), webdesign-gallery.info
// and csstrend.com (no response).
// Reffit (reffit.cc, about 1,320 sites its editors picked since January 2026, mostly
// Korean brand and corporate sites plus studios abroad, read from its sitemap) is
// adapted (reffit.js). Also checked and not adapted: SitesPlaced (a store builder,
// not a gallery), Replo's examples (ad and slogan articles), Vev's showcase
// (microsites and sponsored content), the Hydrogen showcase (about 15 stores), the
// International Design Awards (no site links on its winner pages), CSS Crème (behind
// Vercel's bot checkpoint), Inspirational Web Designs (100 sites), Selected Screens
// (shots posted on X, not sites), purist.design, uiants.co and visuelle.co.uk (a
// design tool, an icon set and an empty page).
// Also checked and not adapted: デザコレ (dezacore.jp, the domain does not resolve), AGT
// smartphone design gallery (agtsmartphonedesign.com, no new entries since April 2021),
// フッターデザイン.com and 見出しデザイン.com (footer-design.com, midashi-design.com:
// footers and headings only, no new entries since 2020 and 2016), ブブンデザインアーカイブ
// (bubundesignarchive.jp, no new entries since 2011), webdesignerjapan.com (a directory of
// freelance designers' own sites), croppy.org, highfloater.com and niceverynice.com (now
// gambling spam, an unrelated business and a personal site), imweb's showcase
// (imweb.me/showcase, 404), ADC Europe's winners (advertising campaigns, few websites)
// and refs.gallery again (its sitemap is open, but every project page is still behind
// Vercel's bot checkpoint).
// Noiced (noiced.com, about 104 hand-picked sites since December 2025, read from its
// paged listing) and The Colophon (thecolophon.com, about 200 sites Ronalds Vilcins
// picked, read from its sitemap) are adapted (noiced.js, thecolophon.js). Also checked
// and not adapted: Ulaş Alyeşil's Collected (a designer's bookmarks, about 140 studio
// and portfolio sites among 700 links to tools and reading), Freesets' inspiration
// list (galleries already read or checked), HeroInspo (hero sections), Destyll
// (landing-page sections), Brand Site Design (brand-guideline sites), Built by
// Designers (an empty page), Bergamote's inspiration page (a handful of agency links),
// Choicely (a Japanese marketing database), Design Minis (tools) and Handheld Design
// (a Substack newsletter).
// Leadership Folios (leadershipfolios.com, about 34 design leaders' portfolios Ben Roach
// annotates, read from its sitemap) is adapted (leadershipfolios.js). Also checked and
// not adapted: Motion Folios (motionfolios.com, client-rendered, no site links in the
// served HTML), Liquid Glass Design (liquidglassdesign.com, UI shots and concepts, not
// sites), Viewport UI (UI shots), Design Everywhere (a Cloudflare challenge), Design
// Spells (behind Vercel's bot checkpoint), Love The Work More (an agency blog),
// ResponsiveDesign.is (now redirects to fireship.dev), Summit Awards (winners on an
// awards platform, mostly agencies' marketing work), the UCDA Design Awards (winners on
// its entry platform, mostly college print work), the Anthem Awards (a Cloudflare
// challenge), Homepage-Helden's yearly list of the most beautiful websites (about 84,
// picked by their awards from Awwwards, CSS Design Awards, Red Dot, SiteInspire and the
// German Design Award, which are read already) and Kopf und Stift's list (an agency
// blog post, about 55 links, many local businesses).
// UI UX Showcase (uiuxshowcase.com, about 686 studios, portfolios and product brands
// in its agency, portfolio and industrial-design sections, read from its post
// sitemaps) is adapted (uiuxshowcase.js); its resources section (tools, fonts,
// templates) is not read. Also checked and not adapted: Fudge Explorer
// (explorer.withfudge.com, captures anyone pins with the Font of Web extension,
// logged-in app screens and IP addresses among them), PersonalWebsites.org (about
// 4,300 personal sites anyone submits, picked for being personal, not for design),
// the three.js forum's Showcase category (mostly demos, games and libraries), webaggr.com
// (now a gambling page), Goodfolios (goodfolios.com, the domain does not resolve),
// Baryum (baryum.co, now a gambling page), Design Index (designindex.xyz, tools and
// resources) and /nk.studio's Inspiring (an agency's own anniversary page).
// Also checked and not adapted: Sitesnap (sitesnap.design, African websites, but
// client-rendered and its pages answer 500), Foodie Design (foodiedesign.framer.website,
// about 30 food and drink sites, mostly small local bakeries, cafés and food trucks),
// Annual Report Archive (annualreport.gallery, scanned print reports on archive.org),
// World Brand Design Society (packaging design), Creative Belgium's awards (winners
// client-rendered), Brand Archive (brandarchive.xyz, 429), Loopa and Digital Design
// Repository (framer.website directories of other galleries and tools), Stash
// (stash.cool) and Designeer's inspiration directory (resource lists whose website
// galleries are all adapted or checked already), Vercel's customers (engineering case
// studies, not design picks) and the Carrd and ExpressionEngine showcases (404).
export const GALLERIES = [awwwards, cssdesignawards, refero, onepagelove, curated, httpster, cssnectar, minimalGallery, darkmodedesign, siteofsites, admiretheweb, bestwebsitegallery, typewolf, hoverstates, siiimple, landinglove, ecommdesign, brutalistwebsites, footerdesign, mindsparklemag, deadsimplesites, landingfolio, csswinner, navbargallery, designnominees, semplice, webdesignclip, csslight, details, saaspages, saaslandingpage, sitesee, landinggallery, cssline, orpetron, unmatchedstyle, a1gallery, seesaw, landingsdev, pricingpages, typio, fourohfours, killerportfolio, webinspoo, astro, gatsby, nuxt, lenis, kirby, wordpress, statamic, muuuuu, awwwardshonorable, wallofportfolios, osmo, wagtail, darkdesign, io3000, responsivejp, ikesai, gallereee, mosaic, saasui, cursorup, oneguu, desengs, wpgallery, storefolio, curategallery, browsingmode, herogallery, threedwebsites, mesh3d, klikkentheke, cryptodesignclub, choooodoii, shopsiteawards, designforb2b, uidesignstudio, finpantheon, landingpagegallery, justadesignlist, glance, tinyblocks, lowww, perfolios, ogimagegallery, designdetails, inspolanding, dragdropship, sectionswtf, topcssgallery, brik, goodwebdesign, nook, brilliantdesign, designnokoto, koreawebdesign, reeoo, arche, lowwwcarbon, framergallery, bestsaaswebdesigns, recent, storefront, palate, uxportfolios, peekpaper, somewhatcreative, animorio, brutalistgarden, typelol, typefoundrydirectory, mabtu, brianlovin, catalog, storeinspo, uidiscovery, uisections, designatlas, norrly, studioarchives, foliosgallery, ecomgallery, purelanding, madeonweb, lovieawards, w3award, communicatorawards, horizoninteractive, webaward, europeandesign, germandesignaward, germanbrandaward, commarts, gooddesignaustralia, visuelt, appliedarts, tagline, altinorumcek, azevhonlapja, bigcommerce, woocommerce, dtcgallery, flatinspire, longlist, bestagencysites, studioeditorspick, kasou, webdesigninspiration, mooistewebsites, soreiine, webdesignerdepot, s5style, pafolios, bestfolios, cofolios, fountn, bentogrids, delightful, gooddesigngallery, awwwardsnominees, csswinnernominees, swup, saasframe, portfolioproject, wowoworks, cmsdesign, awwwardsdirectory, awwwardscategories, webflowenterprise, designdobrasil, fortyeightgallery, allwebsites, aidesigner, techstars, finc, speedrun, hallointer, theindex, theresponsive, tailwind, creativetable, webavantgardes, refto, awesomeportfolios, ctagallery, pagedone, portfolioideas, webdesktops, headlessclub, designerportfolios, sankou, bestofswissweb, partsdesign, web81, webdesignjournal, cartcraze, designmunk, websitedesignawards, nocodesupply, webdesigngarden, webcity, dokle, ilovecreatives, vibrantdesign, japanwdg, katapick, museumofwebsites, madeontilda, reffit, noiced, thecolophon, leadershipfolios, uiuxshowcase, pretzel, capinspo, bestportfolio, webawardkorea, loadmore, musicwebclips, inspo, fontsinuse, wedirectory, agencygallery];
