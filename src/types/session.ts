export type Role = "gestion_humana" | "lider" | "planeacion" | "agente";

export interface Session {
  token: string;
  role: Role;
  issuedAt: string;
  lastActivityAt: string;
}
