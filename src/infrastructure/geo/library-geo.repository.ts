import {
  getCitiesOfState,
  getCityById,
  getCountries,
  getStatesOfCountry,
  type ICountry,
} from '@countrystatecity/countries';
import { Injectable } from '@nestjs/common';
import { GeoRepository, type GeoPlace } from '../../domain/auth/geo.repository.js';

@Injectable()
export class LibraryGeoRepository extends GeoRepository {
  private countriesCache: Promise<ICountry[]> | null = null;

  async listCountries(): Promise<GeoPlace[]> {
    const countries = await this.countries();
    return countries
      .map((country) => ({ id: country.id, name: country.name }))
      .sort(byName);
  }

  async listProvinces(countryId: number): Promise<GeoPlace[]> {
    const country = await this.findCountry(countryId);
    if (!country) {
      return [];
    }

    const states = await getStatesOfCountry(country.iso2);
    return states
      .filter((state) => state.country_id === countryId)
      .map((state) => ({ id: state.id, name: state.name }))
      .sort(byName);
  }

  async listCities(countryId: number, provinceId: number): Promise<GeoPlace[]> {
    const location = await this.findProvince(countryId, provinceId);
    if (!location) {
      return [];
    }

    const cities = await getCitiesOfState(location.country.iso2, location.state.iso2);
    return cities
      .filter((city) => city.state_id === provinceId && city.country_id === countryId)
      .map((city) => ({ id: city.id, name: city.name }))
      .sort(byName);
  }

  async locationExists(
    countryId: number,
    provinceId: number,
    cityId: number,
  ): Promise<boolean> {
    const location = await this.findProvince(countryId, provinceId);
    if (!location) {
      return false;
    }

    const city = await getCityById(location.country.iso2, location.state.iso2, cityId);
    return city?.state_id === provinceId && city.country_id === countryId;
  }

  private countries(): Promise<ICountry[]> {
    this.countriesCache ??= getCountries();
    return this.countriesCache;
  }

  private async findCountry(countryId: number): Promise<ICountry | null> {
    const countries = await this.countries();
    return countries.find((country) => country.id === countryId) ?? null;
  }

  private async findProvince(countryId: number, provinceId: number) {
    const country = await this.findCountry(countryId);
    if (!country) {
      return null;
    }

    const states = await getStatesOfCountry(country.iso2);
    const state = states.find(
      (item) => item.id === provinceId && item.country_id === countryId && item.iso2,
    );
    if (!state) {
      return null;
    }

    return { country, state };
  }
}

function byName(left: GeoPlace, right: GeoPlace): number {
  return left.name.localeCompare(right.name, 'es');
}
