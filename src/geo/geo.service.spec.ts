import { BadRequestException } from '@nestjs/common';
import { GeoRepository, type GeoPlace } from '../domain/auth/geo.repository.js';
import { GeoService } from './geo.service.js';

const countryId = 11;
const provinceId = 24;
const cityId = 100;

describe('GeoService', () => {
  const geo = new MemoryGeo();
  const service = new GeoService(geo);

  it('pide las provincias del país y las ciudades de la provincia', async () => {
    expect(await service.provinces(String(countryId))).toEqual([
      { id: provinceId, nombre: 'Cordoba' },
    ]);
    expect(geo.lastCountryId).toBe(countryId);

    expect(await service.cities(String(countryId), String(provinceId))).toEqual([
      { id: cityId, nombre: 'Alta Gracia' },
    ]);
    expect(geo.lastProvinceId).toBe(provinceId);
  });

  it('rechaza un identificador que no es numérico', async () => {
    await expect(service.provinces('argentina')).rejects.toBeInstanceOf(BadRequestException);
  });
});

class MemoryGeo extends GeoRepository {
  lastCountryId?: number;
  lastProvinceId?: number;

  listCountries(): Promise<GeoPlace[]> {
    return Promise.resolve([{ id: countryId, name: 'Argentina' }]);
  }

  listProvinces(id: number): Promise<GeoPlace[]> {
    this.lastCountryId = id;
    return Promise.resolve(id === countryId ? [{ id: provinceId, name: 'Cordoba' }] : []);
  }

  listCities(country: number, province: number): Promise<GeoPlace[]> {
    this.lastProvinceId = province;
    return Promise.resolve(
      country === countryId && province === provinceId
        ? [{ id: cityId, name: 'Alta Gracia' }]
        : [],
    );
  }

  locationExists(): Promise<boolean> {
    return Promise.resolve(true);
  }
}
