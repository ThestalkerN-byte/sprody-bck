import { UUID } from "crypto";
import { toTournament, toTournamentModel, type TournamentModel } from "./tournament.model.js";

const id = "88888888-8888-4888-8888-888888888888" as UUID;
const organizerId = "11111111-1111-4111-8111-111111111111" as UUID;
const sportId = "55555555-5555-4555-8555-555555555555" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: TournamentModel = {
    id,
    organizador_id: organizerId,
    deporte_id: sportId,
    plantilla_id: null,
    nombre: "Copa",
    cantidad_rondas: 2,
    formato: "liga",
    visibilidad: "publico",
    ciudad: "Rosario",
    complejo: null,
    fecha_limite_pronosticos: null,
    criterio_desempate: "puntos_aciertos_fecha",
    puestos_con_premio: 0,
    token_invitacion: null,
    descripcion: "Torneo de verano",
    estado: "activo",
    costo_inscripcion: null,
    alias_transferencia: null,
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("TournamentModel", () => {
    it("mapea la fila de torneos a la entidad y de vuelta", () => {
        const tournament = toTournament(row);

        expect(toTournamentModel(tournament, { createdAt, updatedAt })).toEqual(row);
    });

    it("mapea costo y alias de inscripción ida y vuelta; una fila sin las columnas queda gratis", () => {
        const paid = { ...row, visibilidad: "privado" as const, costo_inscripcion: 5000, alias_transferencia: "torneo.sprody.mp" };
        const tournament = toTournament(paid);

        expect(tournament.entryFee).toBe(5000);
        expect(tournament.transferAlias).toBe("torneo.sprody.mp");
        expect(toTournamentModel(tournament, { createdAt, updatedAt })).toEqual(paid);
        expect(tournament.with({ name: "Otra" })).toMatchObject({ entryFee: 5000, transferAlias: "torneo.sprody.mp" });

        const { costo_inscripcion: _c, alias_transferencia: _a, ...legacy } = row;
        expect(toTournament(legacy)).toMatchObject({ entryFee: null, transferAlias: null });
    });

    it("with devuelve una instancia nueva con los cambios y el resto intacto", () => {
        const tournament = toTournament(row);

        const changed = tournament.with({ name: "Copa 2027", city: null });

        expect(changed).not.toBe(tournament);
        expect(changed.name).toBe("Copa 2027");
        expect(changed.city).toBeNull();
        expect(changed.id).toBe(tournament.id);
        expect(changed.roundCount).toBe(tournament.roundCount);
        expect(tournament.name).toBe("Copa");
        expect(tournament.city).toBe("Rosario");
    });
});
