// Single entry point for the backend: /api/* is dispatched to the modules in src/server.
import { handleApiRequest } from "@/server/app";

export const GET = handleApiRequest;
export const POST = handleApiRequest;
export const PUT = handleApiRequest;
export const PATCH = handleApiRequest;
export const DELETE = handleApiRequest;
