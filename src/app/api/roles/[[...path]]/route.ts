// Forwards /api/roles and /api/roles/* to the backend's /roles
import { backendRoutes } from "@/lib/backend-proxy";

export const { GET, POST, PUT, DELETE } = backendRoutes("roles");
