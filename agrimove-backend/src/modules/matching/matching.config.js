'use strict';

/**
 * Matching Engine Configuration
 *
 * Weights must sum to 1.0 per perishability level.
 * Adjust here to experiment without changing algorithm code.
 *
 * Factor definitions:
 *   capacity     — how well vehicle capacity fits the requested load
 *   cost         — estimated trip cost vs. farmer's budget
 *   rating       — provider star rating (1–5 mapped to 0–100)
 *   reliability  — provider on-time delivery ratio
 *   perishability— vehicle type suitability for the crop's perishability
 *   deadline     — margin between estimated arrival and delivery deadline
 *   distance     — proximity of vehicle pickup location to farm pickup point
 */

const WEIGHTS_BY_PERISHABILITY = Object.freeze({
  LOW: Object.freeze({
    capacity:     0.20,
    cost:         0.25,   // Cost matters more for low-perishability
    rating:       0.15,
    reliability:  0.10,
    perishability:0.10,
    deadline:     0.10,
    distance:     0.10,
  }),
  MEDIUM: Object.freeze({
    capacity:     0.20,
    cost:         0.15,
    rating:       0.15,
    reliability:  0.15,
    perishability:0.10,
    deadline:     0.15,
    distance:     0.10,
  }),
  HIGH: Object.freeze({
    capacity:     0.15,
    cost:         0.10,
    rating:       0.15,
    reliability:  0.20,   // Reliability critical for perishables
    perishability:0.15,
    deadline:     0.15,
    distance:     0.10,
  }),
  CRITICAL: Object.freeze({
    capacity:     0.15,
    cost:         0.05,   // Cost least important for critical perishables
    rating:       0.10,
    reliability:  0.20,
    perishability:0.20,
    deadline:     0.15,
    distance:     0.15,
  }),
});

// Hard constraint: vehicle must have at least this capacity ratio
const MIN_CAPACITY_RATIO = 0.8;    // vehicle capacity >= 80% of requested load
const MAX_CAPACITY_RATIO = 3.0;    // penalise extreme over-capacity (waste)

// Deadline feasibility: request is infeasible if travel time > deadline window * this factor
const DEADLINE_FEASIBILITY_FACTOR = 0.85;

// Average speed assumption (km/h) used when no route service is available
const DEFAULT_SPEED_KMH = 50;

// Maximum matching candidates to evaluate (performance guard)
const MAX_CANDIDATES = 50;

module.exports = {
  WEIGHTS_BY_PERISHABILITY,
  MIN_CAPACITY_RATIO,
  MAX_CAPACITY_RATIO,
  DEADLINE_FEASIBILITY_FACTOR,
  DEFAULT_SPEED_KMH,
  MAX_CANDIDATES,
};
