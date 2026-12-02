import type { FuelMeterUnit } from './types'

/** Categories that take no fuel: no fuel section on their page. */
const FUEL_FREE_CATEGORIES = ['formwork_scaffolding', 'portacabin']
const KILOMETRE_CATEGORIES = ['car', 'truck_dumper']

export function takesFuel(categoryCode: string) {
  return !FUEL_FREE_CATEGORIES.includes(categoryCode)
}

/** Kilometres for vehicles, engine hours for every other machine. */
export function fuelMeterUnit(categoryCode: string): FuelMeterUnit {
  return KILOMETRE_CATEGORIES.includes(categoryCode) ? 'km' : 'hours'
}
