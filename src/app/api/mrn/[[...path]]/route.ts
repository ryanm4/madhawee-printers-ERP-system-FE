// Forwards /api/mrn and /api/mrn/* to the backend's /mrn
import { backendRoutes } from "@/lib/backend-proxy";

export const { GET, POST, PUT, DELETE } = backendRoutes("mrn");
