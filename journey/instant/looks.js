// Home & Me instant design: the finishes of every design on the site, as colours and materials for the 3D model.
// Ids are the design ids of ../products.js, so a design picked there opens here.
//
// floor: [pattern, colour]   patterns: plank, herring, tile, terrazzo, screed, marble, encaustic
// wood: joinery timber       front: cabinet colour ('' = the timber itself)   top: worktop [pattern, colour]
// feature: [pattern, colour] for the TV wall and bed wall: slat, panel, stone, marble, plain, arch
const L = (name, wall, floor, wood, front, top, sofa, accent, metal, feature, more = {}) => ({ name, wall, floor, wood, front, top, sofa, accent, metal, feature, bed: more.bed || '#efebe3', curtain: more.curtain || '#ece7dc', rug: more.rug || '#d9d1c2', bath: more.bath || ['tile', '#d8d4cc'], light: more.light || '#ffe2bd', chair: more.chair || wood, round: !!more.round, plants: more.plants || 1 });
const BLACK = '#26252a', BRASS = '#b48a4a', STEEL = '#b9bbbd', WHITE = '#f3f1ec';

export const LOOKS = {
  'minimalist': L('Minimalist', '#e4dacb', ['tile', '#cfc6b8'], '#86603f', '#c8bcae', ['stone', '#e3dbce'], '#cbbfae', '#75665a', '#6e5a48', ['plain', '#cbbda9'], { rug: '#b3a48f', curtain: '#c4b299', bed: '#e8dfd0', bath: ['tile', '#e4dfd6'] }),
  'industrial': L('Industrial', '#c9c6c1', ['screed', '#9c9994'], '#7d5b41', '#3d3c3e', ['screed', '#7f7c78'], '#7a4b32', '#b5622f', BLACK, ['screed', '#8f8b86'], { rug: '#6f6a66', curtain: '#8b8680', bed: '#b9b4ac', bath: ['tile', '#8b8986'] }),
  'modern-classic': L('Modern Classic', '#efeae1', ['herring', '#b8946c'], '#8a6446', '#e9e3d7', ['marble', '#f1eee9'], '#d8cdbb', '#3d5566', BRASS, ['panel', '#e6dfd2'], { rug: '#cfc6b7', bath: ['marble', '#eeebe6'] }),
  'muji': L('Muji', '#f3eee4', ['plank', '#d2b48c'], '#d0ad82', '', ['stone', '#e8e2d6'], '#d9cfbd', '#a08a6b', STEEL, ['plain', '#e8dfcf'], { rug: '#e3d9c6' }),
  'scandinavian': L('Scandinavian', '#f6f5f1', ['plank', '#dcc5a3'], '#d9bd94', '#f4f2ed', ['stone', '#ecebe7'], '#aeb5b6', '#7f9a94', BLACK, ['slat', '#d9bd94'], { rug: '#e6e4de', bed: '#e4e7e6', plants: 2 }),
  'contemporary': L('Contemporary', '#ebe8e2', ['plank', '#a98563'], '#7c5b42', '#d6d0c6', ['marble', '#e9e6e1'], '#a59c8f', '#2f4a57', BLACK, ['marble', '#d9d4cb']),
  'modern-oriental': L('Modern Oriental', '#ece5d8', ['plank', '#6d4a34'], '#4f3324', '', ['stone', '#4a4643'], '#d3c5ac', '#8f2f28', BRASS, ['slat', '#4f3324'], { rug: '#b9a88b', curtain: '#d9ccb4' }),
  'contemporary-luxe': L('Contemporary Luxe', '#e3ddd4', ['marble', '#e8e3da'], '#5b4032', '#4d4540', ['marble', '#d8d0c5'], '#c9bda9', '#7b5a3c', BRASS, ['marble', '#bcb0a0'], { rug: '#cfc5b4', bath: ['marble', '#d9d1c6'] }),
  'mid-century': L('Mid-century Modern', '#f0e9dc', ['plank', '#a9713f'], '#8a532c', '', ['stone', '#ece6da'], '#c0762f', '#2f6b66', BRASS, ['slat', '#8a532c'], { rug: '#d9a95b', curtain: '#e4d6b8', plants: 2 }),
  'rustic-wood': L('Rustic Wood', '#eee4d3', ['plank', '#8f6540'], '#875b37', '', ['screed', '#8f867b'], '#a88f70', '#6a4a30', BLACK, ['panel', '#875b37'], { rug: '#c2ab88', bath: ['tile', '#bfae97'] }),
  'warm-concrete': L('Warm Concrete', '#d3cabd', ['screed', '#b7ab9d'], '#bb946a', '#c5b9aa', ['screed', '#a89c8f'], '#c4b5a1', '#8a5b42', BLACK, ['screed', '#b5a797'], { rug: '#cabda9', bath: ['tile', '#bfb3a4'] }),
  'coastal': L('Coastal', '#f7f6f2', ['plank', '#dccdb5'], '#d8c4a4', '#f5f4f0', ['stone', '#efede8'], '#e8e2d5', '#4f86a0', STEEL, ['panel', '#eef1f0'], { rug: '#d5dfe2', curtain: '#f4f2ec', bath: ['tile', '#c4d9dd'], plants: 2 }),
  'tropical': L('Tropical Resort', '#f0eadc', ['plank', '#96683f'], '#8b5c35', '', ['stone', '#e4dccb'], '#e6dcc6', '#2f5f45', BLACK, ['slat', '#8b5c35'], { rug: '#cdb98f', curtain: '#ece3cf', bath: ['tile', '#7c9a84'], plants: 3 }),
  'cottagecore': L('Cottagecore', '#f5eee0', ['plank', '#c49a6c'], '#b98c5e', '#f1e8d3', ['wood', '#a9794b'], '#dcc6bd', '#9aa77f', BRASS, ['panel', '#e9e2cb'], { rug: '#e3cfc4', curtain: '#f3e6dc', plants: 2 }),
  'biophilic': L('Biophilic Green', '#eef0e6', ['plank', '#b98f62'], '#a87c50', '#7f9474', ['stone', '#dcd9cd'], '#cfcdb9', '#4d7148', BLACK, ['slat', '#a87c50'], { rug: '#b9c2a3', bath: ['tile', '#8fa588'], plants: 4 }),
  'mediterranean': L('Mediterranean', '#f6eee0', ['tile', '#c98a63'], '#9b6d45', '#f1e8d8', ['tile', '#e5d9c3'], '#f0e6d5', '#2f6f95', BLACK, ['arch', '#ecdcc2'], { rug: '#d9b48e', bath: ['encaustic', '#4f8fae'], round: true, plants: 2 }),
  'dark-moody': L('Dark Moody', '#4d4a4a', ['plank', '#4b372b'], '#3f2d23', '#2c2b2e', ['marble', '#3a383a'], '#5c5450', '#a1643b', BRASS, ['slat', '#33241c'], { rug: '#57504b', curtain: '#4a4340', bed: '#7f7770', bath: ['stone', '#4f4c4c'], light: '#ffcf94' }),
  'gothic': L('Gothic Revival', '#3f3a44', ['herring', '#3c2a24'], '#33211d', '#2b2530', ['marble', '#2f2c31'], '#5a2733', '#8c6b3a', BRASS, ['arch', '#2f2934'], { rug: '#5a2f3a', curtain: '#4a2430', bed: '#6f6470', bath: ['stone', '#47434b'], light: '#ffcb8a', round: true }),
  'marble-luxe': L('Marble Luxe', '#f1eeea', ['marble', '#f0ede8'], '#8e6a4d', '#e9e4dd', ['marble', '#f4f2ee'], '#dcd3c7', '#a8824a', BRASS, ['marble', '#e9e5df'], { bath: ['marble', '#f0ede9'], rug: '#ddd5c8' }),
  'peranakan': L('Peranakan Straits', '#eef3ea', ['encaustic', '#5fa9a0'], '#7a4a2c', '#6fb3aa', ['marble', '#f0ece3'], '#c9524e', '#e0a83f', BRASS, ['panel', '#86c2b7'], { rug: '#d98f86', curtain: '#f2e3c9', bath: ['encaustic', '#d0686a'], round: true, plants: 2 }),
  'heritage-blue': L('Heritage Blue', '#eeeae0', ['terrazzo', '#dedad0'], '#9a714a', '#2f4d6e', ['terrazzo', '#e6e2d9'], '#c9c2b1', '#2f4d6e', BRASS, ['panel', '#3b5a7c'], { rug: '#a9b6c3', bath: ['terrazzo', '#cfd3d6'] }),
  'art-deco': L('Art Deco', '#ece4d5', ['marble', '#e6ded0'], '#4b2e22', '#1f3f42', ['marble', '#2c2b2d'], '#1f5552', '#b48a4a', BRASS, ['slat', '#24494b'], { rug: '#c9a968', curtain: '#2b5453', bath: ['marble', '#e8e2d7'], round: true }),
  'victorian': L('Victorian Heritage', '#dfe0cf', ['herring', '#7a5033'], '#5b3624', '#2f4a3a', ['marble', '#ebe7de'], '#7a3036', '#b48a4a', BRASS, ['panel', '#35523f'], { rug: '#8c4a45', curtain: '#5d2f33', bath: ['encaustic', '#556b5c'], round: true }),
  'retro-terrazzo': L('Retro Terrazzo', '#f4efe3', ['terrazzo', '#e8dfd0'], '#c08a55', '#9fcab7', ['terrazzo', '#efe7da'], '#d07a55', '#4b9a86', STEEL, ['tile', '#a9d0bf'], { rug: '#e6b793', bath: ['tile', '#a9d0bf'], round: true, plants: 2 }),
  'family-warm': L('Family Warm', '#f5efe4', ['plank', '#c9a277'], '#c3976a', '#efe6d6', ['stone', '#e9e2d5'], '#c7b59b', '#d08c5b', STEEL, ['slat', '#c3976a'], { rug: '#e0cfb4', round: true, plants: 2 }),
  'hotel-suite': L('Hotel Suite', '#ddd6cb', ['marble', '#d9d2c7'], '#6b4a35', '#5a463a', ['marble', '#cfc6b9'], '#b3a693', '#2e3b4a', BRASS, ['panel', '#a3917d'], { bed: '#f6f4ef', rug: '#b9ab98', curtain: '#b8ab9a', bath: ['marble', '#d6cdc0'] }),
  'japandi': L('Japandi', '#eee7db', ['plank', '#c5a57e'], '#a9835a', '#d8cdbc', ['stone', '#d9d0c1'], '#cbbfa9', '#5f6b58', BLACK, ['slat', '#a9835a'], { bed: '#ece5d8', curtain: '#ece4d4', rug: '#d6c9b2', bath: ['tile', '#cfc3b0'], light: '#ffdcae' }),
  'bohemian': L('Bohemian', '#f1e5d3', ['plank', '#a8764a'], '#a9743f', '#e9dcc4', ['wood', '#9a6a3d'], '#d9c3a0', '#b4532f', BRASS, ['arch', '#c67f58'], { bed: '#efe3cf', curtain: '#ead9bd', rug: '#b9694a', bath: ['encaustic', '#b4633f'], round: true, plants: 3 }),
  'spa-stone': L('Spa Stone', '#d9d2c6', ['stone', '#b9b0a2'], '#8a6a4c', '#a9998a', ['stone', '#a89e90'], '#c9beac', '#6f7d72', BLACK, ['stone', '#a59a8a'], { bed: '#ece6da', curtain: '#ddd3c2', rug: '#b8ac9a', bath: ['stone', '#a49a8c'], light: '#ffd49c' }),
  'soft-neutral': L('Soft Neutral', '#f1e9dd', ['plank', '#d3b993'], '#cfb38c', '#e3d6c3', ['stone', '#e6dccd'], '#dccdb7', '#b79f86', STEEL, ['plain', '#e0d2bd'], { bed: '#f0e8da', curtain: '#efe6d7', rug: '#e0d3bf', bath: ['tile', '#ddd0bd'], round: true }),
  'study-wfh': L('Home Study', '#eceae4', ['plank', '#b99468'], '#b28757', '#51605f', ['stone', '#d9d6cd'], '#8f9a97', '#c0873f', BLACK, ['plain', '#51605f'], { bed: '#e6e6e0', curtain: '#e6e3da', rug: '#c8cbc4', bath: ['tile', '#cfd1cb'] }),
  'gamer': L('Gamer Setup', '#3d3f47', ['plank', '#4a4138'], '#4c3b30', '#26272c', ['stone', '#303138'], '#4a4c55', '#7b4dff', BLACK, ['slat', '#2b2c32'], { bed: '#6d6f79', curtain: '#35363d', rug: '#3c3d45', bath: ['stone', '#4a4c53'], light: '#ffd6a8', chair: '#26272c' }),
  'cyberpunk': L('Cyberpunk Neon', '#2f2c38', ['marble', '#3a3843'], '#3b2a33', '#17161c', ['marble', '#26242d'], '#3f3350', '#e0338f', STEEL, ['marble', '#1d1b24'], { bed: '#575062', curtain: '#33293f', rug: '#40304f', bath: ['marble', '#35323d'], light: '#ffc9e6', chair: '#17161c' }),
};
export const lookFor = (id) => LOOKS[id] || LOOKS.minimalist;
export { WHITE, BLACK };
