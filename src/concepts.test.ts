import { describe, it, expect } from "vitest";
import { conceptsForCategory } from "./concepts";
import { empty, type Movement, type Recurring } from "./data";

const movement = (
  merchant: string,
  category: string,
  type: Movement["type"] = "expense",
): Movement => ({
  id: `${merchant}-${category}`,
  merchant,
  category,
  type,
  amount: 10,
  method: "Efectivo",
  date: "2026-12-08",
  notes: "",
});
const recurring = (merchant: string, category: string): Recurring => ({
  id: merchant,
  merchant,
  category,
  amount: 20,
  method: "Efectivo",
  nextDate: "2027-01-01",
  frequency: "monthly",
  active: true,
  anchorDay: 1,
});

describe("sugerencias por categoría", () => {
  it("incluye solo conceptos registrados en la categoría y elimina duplicados", () => {
    const data = {
      ...empty(),
      movements: [
        movement("Café Luna", "Restaurantes"),
        movement("Café Parque", "Alimentación"),
        movement("Café Luna", "Restaurantes"),
        movement("Almuerzo", "Restaurantes"),
      ],
      recurrents: [
        recurring("Cena mensual", "Restaurantes"),
        recurring("Café Luna", "Restaurantes"),
        recurring("Seguro", "Seguros"),
      ],
    };
    expect(conceptsForCategory(data, "Restaurantes")).toEqual([
      "Almuerzo",
      "Café Luna",
      "Cena mensual",
    ]);
    expect(conceptsForCategory(data, "Alimentación")).toEqual(["Café Parque"]);
    expect(conceptsForCategory(data, "Seguros")).toEqual(["Seguro"]);
  });
  it("conserva asociaciones del mismo establecimiento a distintas categorías", () => {
    const data = {
      ...empty(),
      movements: [movement("Tienda", "Hogar"), movement("Tienda", "Salud")],
    };
    expect(conceptsForCategory(data, "Hogar")).toEqual(["Tienda"]);
    expect(conceptsForCategory(data, "Salud")).toEqual(["Tienda"]);
  });
  it("no sugiere traspasos ni valores vacíos y permite categorías sin historial", () => {
    const data = {
      ...empty(),
      movements: [
        movement("Retiro", "Hogar", "transfer"),
        movement("", "Hogar"),
      ],
    };
    expect(conceptsForCategory(data, "Hogar")).toEqual([]);
    expect(conceptsForCategory(empty(), "Nueva categoría")).toEqual([]);
  });
});
