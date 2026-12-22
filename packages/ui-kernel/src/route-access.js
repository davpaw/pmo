/**
 * Which routes a signed-in person may see (step 8.23.36). A module may list `roles` on a route: the platform roles that may use
 * what the route shows. A person none of whose roles is listed does not see the route in the rail, cannot navigate to it, and lands on
 * the role's landing route if they were on it. A route with no roles listed is open to everyone, as every route was before, and with
 * nobody signed in (the standalone demonstration) every route stays. This hides a menu option the platform would refuse anyway; it
 * adds no authority, and the platform still decides every read and change.
 */
export const routeAllowed = (route, actor) => !route?.roles?.length || !actor || route.roles.some((role) => actor.roles?.includes(role))
export const routesFor = (routes, actor) => (routes || []).filter((route) => routeAllowed(route, actor))
