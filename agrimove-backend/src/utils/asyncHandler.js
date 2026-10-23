'use strict';

/**
 * asyncHandler — Async Controller Wrapper
 *
 * Eliminates try-catch boilerplate from every async controller function.
 * Any rejected promise or thrown error inside a controller is automatically
 * forwarded to Express's next(err) → global error middleware.
 *
 * Usage:
 *   router.get('/profile', asyncHandler(async (req, res) => {
 *     const user = await UserService.findById(req.user._id);
 *     res.json(user);
 *   }));
 *
 * Without asyncHandler, a forgotten try-catch would cause Express to hang
 * instead of returning an error response.
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
