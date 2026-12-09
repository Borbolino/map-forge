// Each theme colours the biome classes plus the ink, paper and symbol colours.
export const THEMES = {
  parchment: {
    name: 'Parchment',
    paper: '#efe3c4', ink: '#3b2a1b', stain: '#c8a874', vignette: '#6b4a2b',
    water: '#aebfb3', ripple: '#4e6a62', river: '#5f817b',
    forest: '#97a066', grassland: '#dcd3a0', farmland: '#e4d6a4', wetland: '#a8b493',
    barren: '#e2c994', ice: '#f5f2e8', settlement: '#c99b7a', mountain: '#b9a27e', peak: '#f3eee2',
    shadow: '#5a4630', highlight: '#fff8e6', border: '#7a3b2a', trail: '#5a4026',
    mtnFill: '#e6d7b2', mtnShade: '#b29a72', snow: '#fbf8f0', treeFill: '#7f8c52', treeShade: '#5f6b3c',
    roof: '#a8643e',
  },
  atlas: {
    name: 'Biome Atlas',
    paper: '#f3ecd9', ink: '#2f2a24', stain: '#d9c39a', vignette: '#5a4630',
    water: '#6fa3c7', ripple: '#2f5f86', river: '#4f86b3',
    forest: '#4f8a43', grassland: '#bfd98a', farmland: '#e6d27e', wetland: '#6fa99b',
    barren: '#e8cf95', ice: '#eef6f9', settlement: '#c96a52', mountain: '#a98d72', peak: '#f7f7f5',
    shadow: '#3d3a33', highlight: '#ffffff', border: '#8a2f2f', trail: '#5b4636',
    mtnFill: '#d9c6a3', mtnShade: '#8f7658', snow: '#ffffff', treeFill: '#3f7a36', treeShade: '#2c5a27',
    roof: '#b0412f',
  },
  frost: {
    name: 'Frostlands',
    paper: '#eef1f2', ink: '#24323d', stain: '#b8c6cf', vignette: '#2c3e50',
    water: '#8fa9bd', ripple: '#33506a', river: '#5d7f9b',
    forest: '#7e9a8f', grassland: '#dde5df', farmland: '#e3e7de', wetland: '#a3b8b3',
    barren: '#d9d6cc', ice: '#ffffff', settlement: '#a3857d', mountain: '#b6c2ca', peak: '#ffffff',
    shadow: '#2f4050', highlight: '#ffffff', border: '#5a2e3e', trail: '#3d4c58',
    mtnFill: '#f2f5f6', mtnShade: '#a3b4c1', snow: '#ffffff', treeFill: '#5f7f74', treeShade: '#3f5a52',
    roof: '#7a5a55',
  },
  ink: {
    name: 'Ink & Quill',
    paper: '#f4efe3', ink: '#1e1a16', stain: '#cfc3a8', vignette: '#3a332b',
    water: '#e9e4d6', ripple: '#1e1a16', river: '#1e1a16',
    forest: '#e7e0cf', grassland: '#f2ecdf', farmland: '#efe8da', wetland: '#e6e0d1',
    barren: '#f0e7d4', ice: '#f8f5ee', settlement: '#ddd3c1', mountain: '#e3dac7', peak: '#f8f5ee',
    shadow: '#3a332b', highlight: '#ffffff', border: '#1e1a16', trail: '#1e1a16',
    mtnFill: '#f4efe3', mtnShade: '#b5ab99', snow: '#ffffff', treeFill: '#f4efe3', treeShade: '#8c8272',
    roof: '#8c8272',
  },
  ash: {
    name: 'Ashen Realm',
    paper: '#cdbfa8', ink: '#2a1a14', stain: '#7a4a30', vignette: '#1a0f0b',
    water: '#5a4741', ripple: '#c46a3a', river: '#d0582c',
    forest: '#6c6748', grassland: '#a69c7b', farmland: '#ae9f80', wetland: '#6b685a',
    barren: '#c0a378', ice: '#d6cfc4', settlement: '#8f3b2a', mountain: '#6a5446', peak: '#d9552a',
    shadow: '#1a0f0b', highlight: '#e9c39a', border: '#b0301f', trail: '#2a1a14',
    mtnFill: '#7a6455', mtnShade: '#3a2a24', snow: '#e8642e', treeFill: '#5c5a3c', treeShade: '#3a3926',
    roof: '#5a1f14',
  },
};

// Land-cover classes (Impact Observatory / Esri 10 m Land Use/Land Cover) → biome key.
export const BIOMES = [
  { key: 'water', label: 'Water' },
  { key: 'forest', label: 'Forest' },
  { key: 'grassland', label: 'Grassland' },
  { key: 'farmland', label: 'Farmland' },
  { key: 'wetland', label: 'Wetland' },
  { key: 'barren', label: 'Barren / desert' },
  { key: 'ice', label: 'Snow & ice' },
  { key: 'settlement', label: 'Settlement' },
  { key: 'mountain', label: 'Mountains' },
  { key: 'peak', label: 'High peaks' },
];

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
