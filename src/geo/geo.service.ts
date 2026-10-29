import { BadRequestException, Injectable } from '@nestjs/common';
import { GeoRepository, type GeoPlace } from '../domain/auth/geo.repository.js';

@Injectable()
export class GeoService {
  constructor(private readonly geo: GeoRepository) {}

  async countries(): Promise<GeoOption[]> {
    return (await this.geo.listCountries()).map(toOption);
  }

  async provinces(countryId: string): Promise<GeoOption[]> {
    return (await this.geo.listProvinces(parseId(countryId))).map(toOption);
  }

  async cities(countryId: string, provinceId: string): Promise<GeoOption[]> {
    return (await this.geo.listCities(parseId(countryId), parseId(provinceId))).map(toOption);
  }
}

export interface GeoOption {
  id: number;
  nombre: string;
}

function toOption(place: GeoPlace): GeoOption {
  return { id: place.id, nombre: place.name };
}

function parseId(value: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new BadRequestException('Identificador inválido');
  }

  return Number(value);
}
