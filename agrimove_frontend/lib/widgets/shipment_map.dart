import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../models/trip.dart';
import '../theme/app_theme.dart';

/// Locations are recorded checkpoints. Lines between them are not road directions.
class ShipmentMap extends StatelessWidget {
  final List<DeliveryStatusLog> logs;
  const ShipmentMap({super.key, required this.logs});
  @override
  Widget build(BuildContext context) {
    final ordered = [...logs]
      ..sort((a, b) => a.timestamp.compareTo(b.timestamp));
    final points = [
      for (final e in ordered)
        if (e.latitude != null &&
            e.longitude != null &&
            e.latitude!.abs() <= 90 &&
            e.longitude!.abs() <= 180)
          LatLng(e.latitude!, e.longitude!)
    ];
    final multiple = points.toSet().length > 1;
    return Card(
        margin: EdgeInsets.zero,
        clipBehavior: Clip.antiAlias,
        child:
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
              padding: const EdgeInsets.all(18),
              child: Row(children: [
                const Icon(Icons.route_rounded, color: AppColors.forest),
                const SizedBox(width: 10),
                const Expanded(
                    child: Text('Recorded route',
                        style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -.5))),
                Text('${points.length} stops',
                    style: const TextStyle(color: AppColors.textMuted))
              ])),
          if (points.isEmpty)
            const Padding(
                padding: EdgeInsets.fromLTRB(20, 0, 20, 20),
                child: Text('The map will appear when a location is recorded.'))
          else ...[
            SizedBox(
                height: 245,
                child: FlutterMap(
                    key: ValueKey(points.join(',')),
                    options: MapOptions(
                        initialCenter: points.last,
                        initialZoom: 12,
                        initialCameraFit: multiple
                            ? CameraFit.coordinates(
                                coordinates: points,
                                padding: const EdgeInsets.all(38),
                                maxZoom: 14)
                            : null),
                    children: [
                      TileLayer(
                          urlTemplate:
                              'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                          userAgentPackageName:
                              'com.dynamicagrilogistics.farmer_logistics_mobile'),
                      if (multiple)
                        PolylineLayer(polylines: [
                          Polyline(
                              points: points,
                              strokeWidth: 4,
                              color: AppColors.forest)
                        ]),
                      MarkerLayer(markers: [
                        for (final (i, point) in points.indexed)
                          Marker(
                              point: point,
                              width: 36,
                              height: 36,
                              child: CircleAvatar(
                                  backgroundColor: i == points.length - 1
                                      ? AppColors.charcoal
                                      : AppColors.yellow,
                                  child: Icon(
                                      i == points.length - 1
                                          ? Icons.local_shipping_outlined
                                          : Icons.place_outlined,
                                      size: 18,
                                      color: i == points.length - 1
                                          ? Colors.white
                                          : AppColors.charcoal)))
                      ]),
                      const Align(
                          alignment: Alignment.bottomRight,
                          child: ColoredBox(
                              color: Colors.white,
                              child: Padding(
                                  padding: EdgeInsets.all(3),
                                  child: Text('© OpenStreetMap contributors',
                                      style: TextStyle(fontSize: 11)))))
                    ])),
            const Padding(
                padding: EdgeInsets.all(14),
                child: Text(
                    'Truck marker shows the last reported location. Lines connect recorded points.',
                    style: TextStyle(fontSize: 12, color: AppColors.textMuted)))
          ]
        ]));
  }
}
