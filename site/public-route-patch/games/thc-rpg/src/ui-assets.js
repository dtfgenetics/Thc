export const ASSET_PATHS = Object.freeze({
    favicon: './src/assets/brand/favicon.svg',
    emblem: './src/assets/brand/thc-rpg-emblem.svg',
    iconSprite: './src/assets/ui/icons.svg',
    characters: Object.freeze({
        old_man_jenkins: './src/assets/characters/old-man-jenkins.svg'
    }),
    environments: Object.freeze({
        grow_room: './src/assets/environment/scene-grow-room.svg',
        main_street: './src/assets/environment/scene-main-street.svg',
        mentor_shop: './src/assets/environment/scene-mentor-shop.svg'
    }),
    plants: Object.freeze({
        empty: './src/assets/plants/stage-empty.svg',
        seed: './src/assets/plants/stage-seed.svg',
        seedling: './src/assets/plants/stage-seedling.svg',
        vegetative: './src/assets/plants/stage-vegetative.svg',
        flowering: './src/assets/plants/stage-flowering.svg',
        harvest_ready: './src/assets/plants/stage-harvest-ready.svg'
    })
});

export const STRAIN_ACCENTS = Object.freeze({
    blue_mango: { primary: '#5ea8d8', secondary: '#e9ad4e', label: 'Blue Mango' },
    blue_bubblegum: { primary: '#cf82b4', secondary: '#6da5df', label: 'Blue Bubblegum' },
    mango_bubbles: { primary: '#ebb050', secondary: '#c988b8', label: 'Mango Bubbles' },
    zestberry: { primary: '#b5d65c', secondary: '#e4924c', label: 'Zestberry' }
});

export const LOCATION_ICONS = Object.freeze({
    grow_room: 'room',
    main_street: 'travel',
    mentor_shop: 'shop'
});

export const SLOT_ICONS = Object.freeze({
    lighting: 'light',
    climate: 'climate',
    monitoring: 'monitor'
});

let spritePromise = null;

export function ensureIconSprite() {
    if (document.getElementById('thc-icon-sprite')) return Promise.resolve();
    if (spritePromise) return spritePromise;
    spritePromise = fetch(ASSET_PATHS.iconSprite, { cache: 'force-cache' })
        .then(response => {
            if (!response.ok) throw new Error(`Icon sprite HTTP ${response.status}`);
            return response.text();
        })
        .then(markup => {
            const holder = document.createElement('div');
            holder.innerHTML = markup.trim();
            const svg = holder.querySelector('svg');
            if (!svg) return;
            svg.id = 'thc-icon-sprite';
            svg.setAttribute('aria-hidden', 'true');
            svg.style.position = 'absolute';
            svg.style.width = '0';
            svg.style.height = '0';
            svg.style.overflow = 'hidden';
            document.body.prepend(svg);
        })
        .catch(error => {
            console.warn('Could not inline SVG icon sprite:', error);
            spritePromise = null;
        });
    return spritePromise;
}

export function createIcon(name, className = 'ui-icon') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#icon-${name}`);
    svg.append(use);
    return svg;
}

export function iconMarkup(name, className = 'ui-icon') {
    return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`;
}

export function plantAssetPath(stage) {
    return ASSET_PATHS.plants[stage] || ASSET_PATHS.plants.seedling;
}

export function environmentAssetPath(locationId) {
    return ASSET_PATHS.environments[locationId] || ASSET_PATHS.environments.grow_room;
}

export function characterAssetPath(npcId) {
    return ASSET_PATHS.characters[npcId] || ASSET_PATHS.characters.old_man_jenkins;
}

export function strainAccent(geneticsId) {
    return STRAIN_ACCENTS[geneticsId] || { primary: '#6f9847', secondary: '#d5b15a', label: '' };
}
