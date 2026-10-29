export interface GeoPlace {
    readonly id: number;
    readonly name: string;
}

export abstract class GeoRepository {
    abstract listCountries(): Promise<GeoPlace[]>;
    abstract listProvinces(countryId: number): Promise<GeoPlace[]>;
    abstract listCities(countryId: number, provinceId: number): Promise<GeoPlace[]>;
    abstract locationExists(
        countryId: number,
        provinceId: number,
        cityId: number,
    ): Promise<boolean>;
}
