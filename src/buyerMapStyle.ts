import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { streetStyle } from './desk/mapStyle'
import { missouriBounds } from './idxSearch'

// Keep the office theme available, using only this site's public road tiles.
// Switching colors does not replace the camera or request another search.
export function buyerMapStyle(dark: boolean): StyleSpecification {
  const root = window.location.origin + '/api/idx/'
  const layers: LayerSpecification[] = []
  for (const layer of streetStyle().layers) {
    if (layer.type === 'background') {
      layers.push(dark ? layer : { ...layer, paint: { 'background-color': '#f3f2eb' } })
      continue
    }
    if (!('source' in layer) || layer.source !== 'base') continue
    if (layer.id === 'towns' && layer.type === 'symbol' && layer.layout) {
      delete layer.layout['text-variable-anchor']
      delete layer.layout['text-radial-offset']
      layer.layout['text-anchor'] = 'center'
    }
    if (dark) {
      layers.push(layer)
      continue
    }
    if (layer.type === 'fill') {
      if (layer.id === 'woods') {
        layer.paint = {
          'fill-color': [
            'match',
            ['get', 'kind'],
            ['wood', 'forest'],
            '#dae9d4',
            'urban_area',
            '#ebece8',
            'grassland',
            '#ebf1df',
            '#f0f1e7',
          ],
        }
      } else if (layer.id === 'use') {
        layer.paint = {
          'fill-color': [
            'match',
            ['get', 'kind'],
            ['wood', 'forest', 'nature_reserve'],
            '#d6e8cf',
            ['park', 'recreation_ground', 'golf_course', 'cemetery', 'grass'],
            '#c9e4c6',
            ['industrial', 'commercial', 'retail', 'hospital'],
            '#ece8e3',
            ['residential', 'neighbourhood'],
            '#eaece8',
            'farmland',
            '#f3f2ea',
            '#eaeee4',
          ],
        }
      } else if (layer.id === 'water') layer.paint = { 'fill-color': '#a8d4e8' }
      else if (layer.id === 'structures')
        layer.paint = { 'fill-color': '#dcd9d2', 'fill-outline-color': '#d1cfc6' }
    }
    if (layer.type === 'line') {
      if (layer.id === 'streams') layer.paint = { 'line-color': '#99ccdf', 'line-width': 2 }
      else {
        const casing = layer.id.endsWith('-casing')
        const road = layer.id.replace('-casing', '')
        const route = road === 'highway'
        const main = road === 'major_road'
        const color = route
          ? casing
            ? '#d6b16d'
            : '#f9da97'
          : casing
            ? main
              ? '#cac4b6'
              : '#d8dad3'
            : road === 'path'
              ? '#e2e0d4'
              : '#fff'
        const width = route ? 3.3 : main ? 2.5 : road === 'medium_road' ? 1.9 : 1.35
        const edge = casing ? 1.45 : 0
        layer.paint = {
          'line-color': color,
          'line-width': [
            'interpolate',
            ['exponential', 1.28],
            ['zoom'],
            6,
            0.65 + edge * 0.5,
            10,
            width * 0.72 + edge,
            14,
            width * 1.9 + edge,
            18,
            width * 5.6 + edge,
          ],
        }
      }
    }
    if (layer.type === 'symbol') {
      const town = layer.id === 'towns'
      layer.paint = {
        'text-color': town ? '#34433f' : '#626963',
        'text-halo-color': '#fffef9',
        'text-halo-width': town ? 1.8 : 1.5,
      }
      layer.layout = {
        ...layer.layout,
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, town ? 13 : 11, 14, town ? 16 : 12, 17, 14],
        'text-letter-spacing': town ? 0.015 : 0,
      }
    }
    layers.push(layer)
  }
  const roads: LayerSpecification = {
    id: 'routes',
    type: 'symbol',
    source: 'base',
    'source-layer': 'roads',
    minzoom: 8,
    maxzoom: 13,
    filter: ['all', ['==', ['get', 'kind'], 'highway'], ['has', 'ref']],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 380,
      'text-font': ['Noto'],
      'text-field': ['get', 'ref'],
      'text-max-angle': 22,
      'text-size': 10,
      'text-padding': 8,
      'text-letter-spacing': 0.02,
    },
    paint: {
      'text-color': dark ? '#f4ebd7' : '#766246',
      'text-halo-color': dark ? '#222a30' : '#fff9eb',
      'text-halo-width': 2,
    },
  }
  layers.push(roads)
  // City names take precedence over route numbers. At a regional zoom put
  // the text below its point so a price fits above the town.
  const index = layers.findIndex((l) => l.id === 'towns')
  if (index >= 0) {
    const [towns] = layers.splice(index, 1)
    if (towns.type === 'symbol') {
      towns.paint = {
        ...towns.paint,
        'text-translate': ['step', ['zoom'], ['literal', [0, 26]], 9, ['literal', [0, 0]]],
        'text-translate-anchor': 'viewport',
      }
    }
    layers.push(towns)
  }
  return {
    version: 8,
    glyphs: root + 'font/{fontstack}/{range}',
    sources: {
      base: {
        type: 'vector',
        tiles: [root + 'streets/{z}/{x}/{y}'],
        minzoom: 5,
        maxzoom: 15,
        bounds: missouriBounds,
      },
    },
    layers,
  }
}
