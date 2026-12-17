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

// Default distance (km) used when no GPS and no city-centroid is available
const DEFAULT_DISTANCE_KM = 50;

/**
 * Approximate city centroids for the most common Indian agricultural hubs.
 * Keys are lowercase city names.  Used as a fallback when driver GPS is unavailable
 * but the provider's registered city is known.
 *
 * Coordinates: [lng, lat]  (GeoJSON order)
 */
const CITY_CENTROIDS = Object.freeze({
  pune:        { lat: 18.5204, lng: 73.8567 },
  mumbai:      { lat: 19.0760, lng: 72.8777 },
  nashik:      { lat: 19.9975, lng: 73.7898 },
  nagpur:      { lat: 21.1458, lng: 79.0882 },
  aurangabad:  { lat: 19.8762, lng: 75.3433 },
  delhi:       { lat: 28.6139, lng: 77.2090 },
  jaipur:      { lat: 26.9124, lng: 75.7873 },
  lucknow:     { lat: 26.8467, lng: 80.9462 },
  patna:       { lat: 25.5941, lng: 85.1376 },
  kolkata:     { lat: 22.5726, lng: 88.3639 },
  hyderabad:   { lat: 17.3850, lng: 78.4867 },
  bangalore:   { lat: 12.9716, lng: 77.5946 },
  chennai:     { lat: 13.0827, lng: 80.2707 },
  ahmedabad:   { lat: 23.0225, lng: 72.5714 },
  surat:       { lat: 21.1702, lng: 72.8311 },
  indore:      { lat: 22.7196, lng: 75.8577 },
  bhopal:      { lat: 23.2599, lng: 77.4126 },
  chandigarh:  { lat: 30.7333, lng: 76.7794 },
  amritsar:    { lat: 31.6340, lng: 74.8723 },
  ludhiana:    { lat: 30.9010, lng: 75.8573 },
  varanasi:    { lat: 25.3176, lng: 82.9739 },
  agra:        { lat: 27.1767, lng: 78.0081 },
  coimbatore:  { lat: 11.0168, lng: 76.9558 },
  madurai:     { lat:  9.9252, lng: 78.1198 },
  vijayawada:  { lat: 16.5062, lng: 80.6480 },
  visakhapatnam:{ lat: 17.6868, lng: 83.2185 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  raipur:      { lat: 21.2514, lng: 81.6296 },
  guwahati:    { lat: 26.1445, lng: 91.7362 },
  shimla:      { lat: 31.1048, lng: 77.1734 },
  dehradun:    { lat: 30.3165, lng: 78.0322 },
});

module.exports = {
  WEIGHTS_BY_PERISHABILITY,
  MIN_CAPACITY_RATIO,
  MAX_CAPACITY_RATIO,
  DEADLINE_FEASIBILITY_FACTOR,
  DEFAULT_SPEED_KMH,
  DEFAULT_DISTANCE_KM,
  MAX_CANDIDATES,
  CITY_CENTROIDS,
};
