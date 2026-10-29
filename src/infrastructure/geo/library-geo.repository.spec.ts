import { LibraryGeoRepository } from './library-geo.repository.js';

describe('LibraryGeoRepository', () => {
  const geo = new LibraryGeoRepository();

  it('resuelve país, provincia y ciudad en cascada', async () => {
    const countries = await geo.listCountries();
    const argentina = countries.find((country) => country.name === 'Argentina');
    expect(argentina).toBeTruthy();

    const provinces = await geo.listProvinces(argentina!.id);
    expect(provinces.length).toBeGreaterThan(0);
    const province = provinces[0];

    const cities = await geo.listCities(argentina!.id, province.id);
    expect(cities.length).toBeGreaterThan(0);

    const city = cities[0];
    expect(await geo.locationExists(argentina!.id, province.id, city.id)).toBe(true);
    expect(await geo.locationExists(argentina!.id, province.id, city.id + 9_999_999)).toBe(
      false,
    );
  });
});
