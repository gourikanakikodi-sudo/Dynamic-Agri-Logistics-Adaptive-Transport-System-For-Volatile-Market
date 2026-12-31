import 'dart:async';
import '../widgets/shipment_records.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/crop.dart';
import '../models/booking.dart';
import '../models/trip.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';
import 'live_tracking_screen.dart';

String _formatQuantity(double quantity) =>
    quantity.toStringAsFixed(quantity == quantity.roundToDouble() ? 0 : 2);

String _formatPrice(double price) =>
    price.toStringAsFixed(price == price.roundToDouble() ? 0 : 2);

class FarmerDashboard extends StatefulWidget {
  const FarmerDashboard({super.key});

  @override
  State<FarmerDashboard> createState() => _FarmerDashboardState();
}

class _FarmerDashboardState extends State<FarmerDashboard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<CropListing> _crops = [];
  List<Map<String, dynamic>> _cropCatalogue = [];
  List<TransportBooking> _bookings = [];
  final Map<String, List<Map<String, dynamic>>> _quotations = {};
  final Map<String, List<Map<String, dynamic>>> _providerRejections = {};
  final Map<String, double> _tariffEstimates = {};
  List<TripAssignment> _trips = [];
  List<Map<String, dynamic>> _invoices = [];
  bool _loading = true;
  String? _errorMessage;
  String _selectedCropFilter = 'ALL';

  // Request Freight Tab State
  final _bookingFormKey = GlobalKey<FormState>();
  CropListing? _selectedFreightCrop;
  final _pickupController = TextEditingController();
  final _destController =
      TextEditingController(text: 'Bengaluru Fresh Produce Hub');
  final _weightController = TextEditingController(text: '1000');
  String _selectedVehicleType = '10-Ton Refrigerated Truck';
  bool _vehicleTypeChosenManually = false;
  DateTime _targetDeliveryDate = DateTime.now().add(const Duration(days: 1));
  double _estimatedFare = 0;
  bool _isEstimatingFare = false;
  bool _fareEstimateAvailable = false;
  String? _fareEstimateError;
  Timer? _fareEstimateDebounce;
  int _fareEstimateRequestId = 0;
  bool _isSubmittingRequest = false;

  final List<String> _vehicleOptions = const [
    '3-Ton Pickup Truck',
    '10-Ton Refrigerated Truck',
    '15-Ton Flatbed Truck',
    '28-Ton Heavy Hauler',
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _fareEstimateDebounce?.cancel();
    _fareEstimateRequestId++;
    _tabController.dispose();
    _pickupController.dispose();
    _destController.dispose();
    _weightController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    final token = Provider.of<AuthService>(context, listen: false).token;
    if (token == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }

    setState(() {
      _loading = true;
      _errorMessage = null;
    });

    try {
      final cropsFuture = ApiService.getCrops(token);
      final catalogueFuture = ApiService.getActiveCropCatalogue(token);
      final crops = await cropsFuture;
      final catalogue = await catalogueFuture;
      final bookingResults = await Future.wait([
        ApiService.getBookings(token),
        ApiService.getFarmerTransportRequests(token),
      ]);
      final booked = bookingResults[0];
      final requests = bookingResults[1];
      final bookedRequestIds =
          booked.map((b) => b.requestId).whereType<String>().toSet();
      final bookings = [
        ...booked,
        ...requests.where((request) => !bookedRequestIds.contains(request.id)),
      ];
      final quotationResults = await Future.wait(requests.map((request) async =>
          MapEntry(request.id,
              await ApiService.getRequestQuotations(token, request.id))));
      final providerRejectionRows =
          await ApiService.records(token, '/transport-requests/rejections');
      final rejectionsByRequest = <String, List<Map<String, dynamic>>>{};
      for (final rejection in providerRejectionRows) {
        final requestId = rejection['requestId']?.toString();
        if (requestId != null && requestId.isNotEmpty) {
          rejectionsByRequest.putIfAbsent(requestId, () => []).add(rejection);
        }
      }
      final quotationsByRequest =
          Map<String, List<Map<String, dynamic>>>.fromEntries(
        quotationResults,
      );
      final bookedRequestIdsWithPrices = booked
          .where((booking) =>
              booking.agreedCost != null || booking.estimatedCost > 0)
          .map((booking) => booking.requestId)
          .whereType<String>()
          .toSet();
      final estimates = <String, double>{};
      await Future.wait(requests.where((request) {
        final status = request.status.toUpperCase();
        return (status == 'OPEN' || status == 'MATCHED') &&
            !bookedRequestIdsWithPrices.contains(request.id) &&
            (quotationsByRequest[request.id]?.isEmpty ?? true);
      }).map((request) async {
        try {
          const vehicleTypes = {
            'TRUCK',
            'MINI_TRUCK',
            'PICKUP_VAN',
            'TEMPO',
            'CONTAINER_TRUCK',
            'REFRIGERATED_TRUCK',
          };
          final preferredVehicleType =
              vehicleTypes.contains(request.vehicleTypeRequired.toUpperCase())
                  ? request.vehicleTypeRequired.toUpperCase()
                  : 'TRUCK';
          final fare = await ApiService.estimateTransportCost(token, {
            'quantityTonnes': request.totalWeightKg / 1000,
            'preferredVehicleType': preferredVehicleType,
            'pickupLocation': {
              'address': request.origin,
              if (request.pickupCoordinates != null)
                'coordinates': request.pickupCoordinates,
            },
            'destination': {
              'address': request.destination,
              if (request.destinationCoordinates != null)
                'coordinates': request.destinationCoordinates,
            },
          });
          if (fare > 0) estimates[request.id] = fare;
        } catch (_) {
          // A missing estimate is shown as unavailable; it must not appear as ₹0.
        }
      }));
      final trips = await ApiService.getTrips(token)
          .catchError((_) => <TripAssignment>[]);
      final invoices = await ApiService.records(token, '/invoices')
          .catchError((_) => <Map<String, dynamic>>[]);

      if (mounted) {
        setState(() {
          _crops = crops;
          _cropCatalogue = catalogue;
          _bookings = bookings;
          _tariffEstimates
            ..clear()
            ..addAll(estimates);
          _quotations
            ..clear()
            ..addEntries(quotationResults);
          _providerRejections
            ..clear()
            ..addAll(rejectionsByRequest);
          _trips = trips;
          _invoices = invoices;
          _loading = false;

          // Auto-select first available crop for freight tab if none selected
          final activeCropIds = catalogue
              .map((crop) => crop['id'] as String?)
              .whereType<String>()
              .toSet();
          final availCrops = crops
              .where((c) =>
                  c.status == 'AVAILABLE' &&
                  c.cropId != null &&
                  activeCropIds.contains(c.cropId))
              .toList();
          if (availCrops.isNotEmpty) {
            if (_selectedFreightCrop == null) {
              _selectCropForFreight(availCrops.first);
            } else {
              // Re-validate: if the previously selected crop is no longer
              // available, fall back to the first available crop.
              final stillAvail =
                  availCrops.any((c) => c.id == _selectedFreightCrop!.id);
              if (stillAvail) {
                _selectedFreightCrop = availCrops.firstWhere(
                  (c) => c.id == _selectedFreightCrop!.id,
                );
              } else {
                _selectCropForFreight(availCrops.first);
              }
            }
          } else {
            _selectedFreightCrop = null;
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorMessage = e.toString().replaceAll('Exception: ', '');
        });
      }
    }
  }

  void _selectCropForFreight(CropListing crop) {
    setState(() {
      _selectedFreightCrop = crop;
      _pickupController.text = crop.location;
      _weightController.text = crop.availableQuantityKg.toStringAsFixed(0);
      _vehicleTypeChosenManually = false;
      _selectedVehicleType =
          _recommendedVehicleType(crop, crop.availableQuantityKg);
    });
    _recalculateFareEstimate();
  }

  String _recommendedVehicleType(CropListing crop, double quantityKg) {
    final needsRefrigeration = _requiresRefrigeration(crop);
    if (needsRefrigeration && quantityKg <= 10000) {
      return '10-Ton Refrigerated Truck';
    }
    if (quantityKg <= 3000) return '3-Ton Pickup Truck';
    if (quantityKg <= 15000) return '15-Ton Flatbed Truck';
    return '28-Ton Heavy Hauler';
  }

  bool _requiresRefrigeration(CropListing? crop) =>
      crop != null &&
      _cropCatalogue.any((item) =>
          item['id'] == crop.cropId && item['requiresRefrigeration'] == true);

  String _effectiveVehicleType() => _requiresRefrigeration(_selectedFreightCrop)
      ? '10-Ton Refrigerated Truck'
      : _selectedVehicleType;

  void _updateVehicleRecommendation(double? quantityKg) {
    final crop = _selectedFreightCrop;
    if (_vehicleTypeChosenManually || crop == null || quantityKg == null)
      return;
    final recommendation = _recommendedVehicleType(crop, quantityKg);
    if (_selectedVehicleType != recommendation) {
      setState(() => _selectedVehicleType = recommendation);
      _recalculateFareEstimate();
    }
  }

  void _recalculateFareEstimate() {
    _fareEstimateDebounce?.cancel();
    final requestId = ++_fareEstimateRequestId;
    final weight = double.tryParse(_weightController.text.trim());
    final origin = _pickupController.text.trim();
    final destination = _destController.text.trim();
    final vehicleType = _effectiveVehicleType();
    final token = Provider.of<AuthService>(context, listen: false).token;

    if (weight == null ||
        !weight.isFinite ||
        weight <= 0 ||
        origin.isEmpty ||
        destination.isEmpty) {
      setState(() {
        _isEstimatingFare = false;
        _fareEstimateAvailable = false;
        _fareEstimateError = weight == null || !weight.isFinite || weight <= 0
            ? 'Enter a valid cargo weight to estimate the tariff.'
            : 'Enter both pickup and destination locations to estimate the tariff.';
      });
      return;
    }

    if (token == null) {
      setState(() {
        _isEstimatingFare = false;
        _fareEstimateAvailable = false;
        _fareEstimateError = 'Sign in again to calculate a transport tariff.';
      });
      return;
    }

    setState(() {
      _isEstimatingFare = true;
      _fareEstimateError = null;
    });

    _fareEstimateDebounce = Timer(const Duration(milliseconds: 500), () {
      _fetchFareEstimate(
        requestId: requestId,
        token: token,
        weight: weight,
        vehicleType: vehicleType,
        origin: origin,
        destination: destination,
      );
    });
  }

  Future<void> _fetchFareEstimate({
    required int requestId,
    required String token,
    required double weight,
    required String vehicleType,
    required String origin,
    required String destination,
  }) async {
    try {
      final locations = await Future.wait([
        ApiService.resolveLocation(token, origin),
        ApiService.resolveLocation(token, destination),
      ]);
      final fare = await ApiService.calculatePricingEstimate(
        token: token,
        weightKg: weight,
        vehicleType: vehicleType,
        origin: origin,
        destination: destination,
        originLng: locations[0][0],
        originLat: locations[0][1],
        destinationLng: locations[1][0],
        destinationLat: locations[1][1],
      );
      if (mounted && requestId == _fareEstimateRequestId) {
        setState(() {
          _estimatedFare = fare;
          _fareEstimateAvailable = true;
          _isEstimatingFare = false;
          _fareEstimateError = null;
        });
      }
    } catch (e) {
      if (mounted && requestId == _fareEstimateRequestId) {
        final message = e.toString().replaceFirst('Exception: ', '');
        final isRateLimited =
            RegExp(r'429|too many requests', caseSensitive: false)
                .hasMatch(message);
        final lowerMessage = message.toLowerCase();
        final isNoRoute = lowerMessage.contains('no driving route');
        final isNetworkFailure = lowerMessage.contains('fetch failed') ||
            lowerMessage.contains('socketexception') ||
            lowerMessage.contains('connection refused');
        final isRouteAccessFailure =
            RegExp(r'\b(401|403)\b').hasMatch(lowerMessage);
        setState(() {
          _isEstimatingFare = false;
          _fareEstimateAvailable = false;
          _fareEstimateError = message
                  .toLowerCase()
                  .contains('could not resolve')
              ? message
              : isRateLimited
                  ? 'The route service is busy. Wait a moment, then try again.'
                  : isNoRoute
                      ? 'No driving route was found. Check the pickup and destination.'
                      : isNetworkFailure
                          ? 'The route service could not be reached. Check the connection and try again.'
                          : isRouteAccessFailure
                              ? 'The route service rejected the request. Check its API access and quota.'
                              : 'Could not estimate the tariff: $message';
        });
      }
    }
  }

  Future<void> _handleFreightSubmit() async {
    if (_bookingFormKey.currentState!.validate()) {
      final token = Provider.of<AuthService>(context, listen: false).token;
      if (token == null) return;

      setState(() => _isSubmittingRequest = true);
      try {
        final pickupAddress = _pickupController.text.trim();
        final destinationAddress = _destController.text.trim();
        final coordinates = await Future.wait([
          ApiService.resolveLocation(token, pickupAddress),
          ApiService.resolveLocation(token, destinationAddress),
        ]);
        final weight = double.parse(_weightController.text.trim());
        final submission = await ApiService.submitTransportRequest(token, {
          'cropListingId': _selectedFreightCrop?.id,
          'cropId': _selectedFreightCrop?.cropId,
          'pickupLocation': pickupAddress,
          'destinationLocation': destinationAddress,
          'pickupCoordinates': coordinates[0],
          'destinationCoordinates': coordinates[1],
          'estimatedWeight': weight,
          'requiredVehicleType': _effectiveVehicleType(),
          'targetDeliveryDate': _targetDeliveryDate.toIso8601String(),
        });

        if (mounted) {
          setState(() {
            _isSubmittingRequest = false;
            _estimatedFare = (submission['fare'] as num).toDouble();
            _fareEstimateAvailable = true;
            _fareEstimateError = null;
          });
          _loadData();
          _tabController.animateTo(2); // Jump to Bookings tab
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Row(
                children: [
                  Icon(Icons.check_circle_outline_rounded,
                      color: Colors.white, size: 20),
                  SizedBox(width: 10),
                  Expanded(
                      child: Text(
                          'Request sent to transport agents for a quotation.')),
                ],
              ),
              backgroundColor: AppColors.successGreen,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
              ),
            ),
          );
        }
      } catch (e) {
        if (mounted) {
          setState(() => _isSubmittingRequest = false);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  const Icon(Icons.error_outline_rounded,
                      color: Colors.white, size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                      child: Text(
                          'Failed to submit request: ${e.toString().replaceAll('Exception: ', '')}')),
                ],
              ),
              backgroundColor: AppColors.errorRed,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
              ),
            ),
          );
        }
      }
    }
  }

  void _showCropDialog({CropListing? existingCrop}) {
    final formKey = GlobalKey<FormState>();
    String? selectedCropId = existingCrop?.cropId;
    final initialUnit = existingCrop?.unit ?? 'kg';
    final qtyCtrl = TextEditingController(
        text: existingCrop != null
            ? _formatQuantity(CropListing.quantityFromKg(
                existingCrop.quantityKg, initialUnit))
            : '');
    final priceCtrl = TextEditingController(
        text: existingCrop != null
            ? _formatPrice(existingCrop.askingPricePerKg)
            : '');
    final locationCtrl =
        TextEditingController(text: existingCrop?.location ?? '');
    final notesCtrl =
        TextEditingController(text: existingCrop?.description ?? '');

    String selectedUnit = initialUnit;
    String selectedStatus = existingCrop?.status ?? 'AVAILABLE';
    DateTime selectedHarvestDate =
        existingCrop != null && existingCrop.harvestDate.isNotEmpty
            ? DateTime.tryParse(existingCrop.harvestDate) ?? DateTime.now()
            : DateTime.now();

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) {
          return AlertDialog(
            title: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.lightGreen,
                    borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                  ),
                  child: const Icon(Icons.eco_rounded,
                      color: AppColors.primaryGreen, size: 22),
                ),
                const SizedBox(width: 12),
                Text(
                  existingCrop == null
                      ? 'List New Crop Produce'
                      : 'Edit Crop Listing',
                  style: const TextStyle(
                      fontSize: 18, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            content: SingleChildScrollView(
              child: Form(
                key: formKey,
                child: SizedBox(
                  width: 440,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      DropdownButtonFormField<String>(
                        initialValue: _cropCatalogue
                                .any((crop) => crop['id'] == selectedCropId)
                            ? selectedCropId
                            : null,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Crop from active catalogue *',
                          prefixIcon: Icon(Icons.grass_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        items: _cropCatalogue
                            .map((crop) => DropdownMenuItem<String>(
                                  value: crop['id'] as String,
                                  child: Text(crop['name'] as String,
                                      overflow: TextOverflow.ellipsis),
                                ))
                            .toList(),
                        onChanged: (value) => selectedCropId = value,
                        validator: (value) => value == null
                            ? 'Select a crop from the active catalogue'
                            : null,
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Expanded(
                            flex: 2,
                            child: TextFormField(
                              controller: qtyCtrl,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                      decimal: true),
                              decoration: const InputDecoration(
                                labelText: 'Total Quantity *',
                                hintText: '5000',
                                prefixIcon: Icon(Icons.scale_rounded,
                                    color: AppColors.primaryGreen),
                              ),
                              validator: (v) {
                                if (v == null || v.trim().isEmpty)
                                  return 'Enter quantity';
                                final numVal = double.tryParse(v);
                                if (numVal == null || numVal <= 0)
                                  return 'Must be > 0';
                                return null;
                              },
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 1,
                            child: DropdownButtonFormField<String>(
                              initialValue: selectedUnit,
                              isExpanded: true,
                              decoration:
                                  const InputDecoration(labelText: 'Unit'),
                              items: const [
                                DropdownMenuItem(
                                    value: 'kg',
                                    child: Text('kg',
                                        overflow: TextOverflow.ellipsis)),
                                DropdownMenuItem(
                                    value: 'quintal',
                                    child: Text('quintal',
                                        overflow: TextOverflow.ellipsis)),
                                DropdownMenuItem(
                                    value: 'ton',
                                    child: Text('ton',
                                        overflow: TextOverflow.ellipsis)),
                              ],
                              onChanged: (val) {
                                if (val != null)
                                  setDialogState(() => selectedUnit = val);
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: priceCtrl,
                        keyboardType: const TextInputType.numberWithOptions(
                            decimal: true),
                        decoration: const InputDecoration(
                          labelText: 'Asking Price (₹/kg) *',
                          hintText: '25',
                          prefixIcon: Icon(Icons.currency_rupee_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty)
                            return 'Enter asking price';
                          final numVal = double.tryParse(v);
                          if (numVal == null || numVal <= 0)
                            return 'Must be > 0';
                          return null;
                        },
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: locationCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Farm Location / Origin *',
                          hintText: 'e.g. Harugeri Farm, Belagavi, Karnataka',
                          prefixIcon: Icon(Icons.location_on_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        validator: (v) => v == null || v.trim().isEmpty
                            ? 'Enter farm pickup address'
                            : null,
                      ),
                      const SizedBox(height: 14),
                      if (existingCrop != null) ...[
                        DropdownButtonFormField<String>(
                          initialValue: selectedStatus,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'Produce Status',
                            prefixIcon: Icon(Icons.tune_rounded,
                                color: AppColors.primaryGreen),
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'AVAILABLE',
                                child: Text('Available for Sale',
                                    overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(
                                value: 'SOLD',
                                child: Text('Sold & Delivered',
                                    overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(
                                value: 'INACTIVE',
                                child: Text('Inactive',
                                    overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (val) {
                            if (val != null)
                              setDialogState(() => selectedStatus = val);
                          },
                        ),
                        const SizedBox(height: 14),
                      ],
                      InkWell(
                        onTap: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: selectedHarvestDate,
                            firstDate: DateTime.now()
                                .subtract(const Duration(days: 365)),
                            lastDate:
                                DateTime.now().add(const Duration(days: 180)),
                          );
                          if (picked != null) {
                            setDialogState(() => selectedHarvestDate = picked);
                          }
                        },
                        child: InputDecorator(
                          decoration: const InputDecoration(
                            labelText: 'Harvest Date',
                            prefixIcon: Icon(Icons.calendar_today_rounded,
                                color: AppColors.primaryGreen),
                            suffixIcon: Icon(Icons.arrow_drop_down),
                          ),
                          child: Text(
                              '${selectedHarvestDate.day}/${selectedHarvestDate.month}/${selectedHarvestDate.year}'),
                        ),
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: notesCtrl,
                        maxLines: 2,
                        decoration: const InputDecoration(
                          labelText: 'Produce Notes / Quality Grade (Optional)',
                          hintText:
                              'e.g. Fresh organic harvest, low moisture grade',
                          prefixIcon: Icon(Icons.notes_rounded,
                              color: AppColors.primaryGreen),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              ElevatedButton(
                onPressed: () async {
                  if (formKey.currentState!.validate()) {
                    final token =
                        Provider.of<AuthService>(context, listen: false).token;
                    if (token == null) return;

                    final enteredQuantity = double.parse(qtyCtrl.text.trim());
                    final quantityKg =
                        CropListing.quantityToKg(enteredQuantity, selectedUnit);
                    final selectedCatalogCrop = _cropCatalogue
                        .firstWhere((crop) => crop['id'] == selectedCropId);
                    final cropData = {
                      'cropId': selectedCropId,
                      'cropType': selectedCatalogCrop['name'],
                      'quantityKg': quantityKg,
                      'quantity': quantityKg,
                      'unit': selectedUnit,
                      'askingPricePerKg': double.parse(priceCtrl.text.trim()),
                      'expectedPrice': double.parse(priceCtrl.text.trim()),
                      'location': locationCtrl.text.trim(),
                      'pickupLocation': locationCtrl.text.trim(),
                      'description': notesCtrl.text.trim(),
                      'status': selectedStatus,
                      'harvestDate': selectedHarvestDate.toIso8601String(),
                    };

                    try {
                      if (existingCrop == null) {
                        await ApiService.createCrop(token, cropData);
                      } else {
                        await ApiService.updateCrop(
                            token, existingCrop.id, cropData);
                      }

                      await _loadData();
                      if (mounted) {
                        Navigator.pop(ctx);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Row(
                              children: [
                                const Icon(Icons.check_circle_outline_rounded,
                                    color: Colors.white, size: 20),
                                const SizedBox(width: 10),
                                Text(existingCrop == null
                                    ? 'Crop produce listed successfully!'
                                    : 'Crop listing updated!'),
                              ],
                            ),
                            backgroundColor: AppColors.successGreen,
                            behavior: SnackBarBehavior.floating,
                            shape: RoundedRectangleBorder(
                              borderRadius:
                                  BorderRadius.circular(AppDimensions.radiusMd),
                            ),
                          ),
                        );
                      }
                    } catch (e) {
                      if (mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Row(
                              children: [
                                const Icon(Icons.error_outline_rounded,
                                    color: Colors.white, size: 20),
                                const SizedBox(width: 10),
                                Expanded(
                                    child: Text(
                                        'Error: ${e.toString().replaceAll('Exception: ', '')}')),
                              ],
                            ),
                            backgroundColor: AppColors.errorRed,
                            behavior: SnackBarBehavior.floating,
                            shape: RoundedRectangleBorder(
                              borderRadius:
                                  BorderRadius.circular(AppDimensions.radiusMd),
                            ),
                          ),
                        );
                      }
                    }
                  }
                },
                child: Text(
                    existingCrop == null ? 'Publish Produce' : 'Save Changes'),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _confirmDeleteCrop(CropListing crop) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Crop Listing?'),
        content: Text(
            'Are you sure you want to remove "${crop.cropType}" from your active marketplace listings?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style:
                ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete Listing'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final token = Provider.of<AuthService>(context, listen: false).token;
      if (token == null) return;

      try {
        await ApiService.deleteCrop(token, crop.id);
        await _loadData();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Row(
                children: [
                  Icon(Icons.check_circle_outline_rounded,
                      color: Colors.white, size: 20),
                  SizedBox(width: 10),
                  Text('Produce listing deleted successfully'),
                ],
              ),
              backgroundColor: AppColors.textDark,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
              ),
            ),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Error: $e'),
              backgroundColor: AppColors.errorRed,
            ),
          );
        }
      }
    }
  }

  double get _totalEstimatedProduceValue {
    double total = 0.0;
    for (final c in _crops) {
      if (c.status.toUpperCase() != 'CANCELLED') {
        total += (c.quantityKg * c.askingPricePerKg);
      }
    }
    return total;
  }

  int get _activeBookingsCount {
    return _bookings.where((b) {
      final s = b.status.toUpperCase();
      return s != 'CANCELLED' && s != 'DELIVERED' && s != 'COMPLETED';
    }).length;
  }

  /// Crops eligible for new freight bookings: AVAILABLE status only.
  /// Identified by unique crop ID, so legitimately distinct records with
  /// the same name are preserved while sold/reserved/deleted ones are excluded.
  List<CropListing> get _availableCrops {
    final activeCropIds = _cropCatalogue
        .map((crop) => crop['id'] as String?)
        .whereType<String>()
        .toSet();
    return _crops
        .where((crop) =>
            crop.status.toUpperCase() == 'AVAILABLE' &&
            crop.cropId != null &&
            activeCropIds.contains(crop.cropId))
        .toList();
  }

  Map<String, num> get _harvestWeights {
    final kg = <String, num>{};
    for (final crop in _availableCrops) {
      kg.update(crop.cropType, (v) => v + crop.quantityKg,
          ifAbsent: () => crop.quantityKg);
    }
    final sorted = kg.entries.toList()
      ..sort((a, b) => b.value.compareTo(a.value));
    return {
      for (final e in sorted.take(3)) e.key: e.value,
      if (sorted.length > 3)
        'Other': sorted.skip(3).fold<num>(0, (sum, e) => sum + e.value)
    };
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: const DashboardTitle('Farmer Produce Dashboard'),
        backgroundColor: AppColors.surfaceWhite,
        actionsIconTheme: const IconThemeData(color: AppColors.primaryGreen),
        actions: [
          ShipmentRecords(auth.token ?? '', 'FARMER', () => _loadData()),
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Produce & Bookings',
            onPressed: _loadData,
          ),
          IconButton(
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Sign Out',
            onPressed: () => auth.logout(),
          ),
        ],
        bottom: TabBar(
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 10),
          controller: _tabController,
          labelStyle:
              const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
          tabs: const [
            Tab(text: 'My Produce'),
            Tab(text: 'Request Freight'),
            Tab(text: 'Bookings'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildMyProduceTab(user),
          _buildRequestFreightTab(),
          _buildBookingsTab(),
        ],
      ),
    );
  }

  // -------------------------------------------------------------
  // TAB 1: MY PRODUCE (MANAGEMENT & CATALOG)
  // -------------------------------------------------------------
  Widget _buildMyProduceTab(user) {
    final filteredCrops = _selectedCropFilter == 'ALL'
        ? _crops
        : _crops
            .where((c) =>
                c.status.toUpperCase() == _selectedCropFilter.toUpperCase())
            .toList();

    return RefreshIndicator(
      onRefresh: _loadData,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
        child: MaxContentWidth(
          maxWidth: 1200,
          padding: EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              WorkspaceHeader(
                  role: 'Verified Producer',
                  name: user?.fullName ?? 'Farmer',
                  detail: user?.phone ?? '',
                  action: FilledButton.icon(
                      onPressed: () => _showCropDialog(),
                      icon: const Icon(Icons.add_rounded, size: 18),
                      label: const Text('List Produce'))),
              const SizedBox(height: 20),

              // KPI Metric Cards Row
              ResponsiveGrid(
                mobileColumns: 1,
                tabletColumns: 3,
                desktopColumns: 3,
                spacing: 12,
                runSpacing: 12,
                children: [
                  AppStatCard(
                    title: 'Active Produce Listings',
                    value: '${_availableCrops.length} Items',
                    icon: Icons.eco_rounded,
                    color: AppColors.primaryGreen,
                    subtitle:
                        '${_availableCrops.fold<double>(0, (sum, c) => sum + c.availableQuantityKg).toStringAsFixed(0)} kg available',
                  ),
                  AppStatCard(
                    title: 'Active Freight Dispatches',
                    value: _activeBookingsCount == 1
                        ? '1 Booking'
                        : '$_activeBookingsCount Bookings',
                    icon: Icons.local_shipping_rounded,
                    color: AppColors.infoBlue,
                    subtitle: _bookings.length == 1
                        ? '1 transport request'
                        : '${_bookings.length} total transport requests',
                  ),
                  AppStatCard(
                    title: 'Est. Produce Portfolio',
                    value: '₹${_totalEstimatedProduceValue.toStringAsFixed(0)}',
                    icon: Icons.currency_rupee_rounded,
                    color: AppColors.secondaryGreen,
                    subtitle: 'Combined harvest asking value',
                  ),
                ],
              ),
              LoadChart(title: 'Harvest by weight · kg', data: _harvestWeights),
              const SizedBox(height: 24),

              // Catalog Filter & Action Bar
              const SectionHeader(
                title: 'Marketplace Produce Inventory',
                subtitle:
                    'Manage active harvests, set asking prices and arrange freight transport.',
              ),
              const SizedBox(height: 8),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 8,
                children: [
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceWhite,
                      borderRadius:
                          BorderRadius.circular(AppDimensions.radiusMd),
                      border: Border.all(color: AppColors.borderLight),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        value: _selectedCropFilter,
                        icon: const Icon(Icons.filter_list_rounded,
                            size: 18, color: AppColors.primaryGreen),
                        style: const TextStyle(
                            fontFamily: 'Roboto',
                            color: AppColors.textDark,
                            fontSize: 13,
                            fontWeight: FontWeight.w600),
                        items: const [
                          DropdownMenuItem(
                              value: 'ALL', child: Text('All Listings')),
                          DropdownMenuItem(
                              value: 'AVAILABLE', child: Text('Available')),
                          DropdownMenuItem(
                              value: 'BOOKED', child: Text('Reserved')),
                          DropdownMenuItem(
                              value: 'SOLD', child: Text('Sold & Delivered')),
                        ],
                        onChanged: (v) {
                          if (v != null)
                            setState(() => _selectedCropFilter = v);
                        },
                      ),
                    ),
                  ),
                  ElevatedButton.icon(
                    onPressed: () => _showCropDialog(),
                    icon: const Icon(Icons.add_rounded, size: 16),
                    label: const Text('List New Crop'),
                    style: ElevatedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 10),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Produce Listings State View
              if (_loading)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.all(48.0),
                    child: CircularProgressIndicator(
                        color: AppColors.primaryGreen),
                  ),
                )
              else if (_errorMessage != null)
                AppErrorState(
                  message: _errorMessage!,
                  onRetry: _loadData,
                )
              else if (filteredCrops.isEmpty)
                AppEmptyState(
                  title: 'No produce listings found',
                  message: _selectedCropFilter == 'ALL'
                      ? 'You have not added any produce listings yet. Click below to publish your harvest to transport aggregators.'
                      : 'No crops found matching the "$_selectedCropFilter" status filter.',
                  actionLabel: 'List New Produce',
                  icon: Icons.eco_outlined,
                  onAction: () => _showCropDialog(),
                )
              else
                ResponsiveGrid(
                    mobileColumns: 1,
                    tabletColumns: 1,
                    desktopColumns: 2,
                    runSpacing: 4,
                    children: [
                      for (final crop in filteredCrops) _buildCropCard(crop)
                    ]),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCropCard(CropListing crop) {
    final estimatedValue = crop.quantityKg * crop.askingPricePerKg;

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.lightGreen,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                        ),
                        child: Icon(
                            crop.cropType.toLowerCase().contains('rice') ||
                                    crop.cropType
                                        .toLowerCase()
                                        .contains('wheat')
                                ? Icons.grass_rounded
                                : Icons.eco_rounded,
                            color: AppColors.forest,
                            size: 24),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              crop.cropType,
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: AppColors.textDark,
                                letterSpacing: -0.2,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Row(
                              children: [
                                const Icon(Icons.location_on_outlined,
                                    size: 14, color: AppColors.textMuted),
                                const SizedBox(width: 4),
                                Expanded(
                                  child: Text(
                                    crop.location,
                                    style: const TextStyle(
                                        fontSize: 12,
                                        color: AppColors.textMuted),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                StatusBadge(status: crop.status),
              ],
            ),
            const Divider(height: 24),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Quantity Listed',
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        'Total ${_formatQuantity(crop.quantityInUnit)} ${crop.unit}\nAvailable ${_formatQuantity(CropListing.quantityFromKg(crop.availableQuantityKg, crop.unit))} ${crop.unit} · Reserved ${_formatQuantity(CropListing.quantityFromKg(crop.reservedQuantityKg, crop.unit))} ${crop.unit}',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppColors.textDark),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Asking Price',
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        '₹${_formatPrice(crop.askingPricePerKg)}/kg',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryGreen),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Estimated Value',
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        '₹${estimatedValue.toStringAsFixed(0)}',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppColors.textDark),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (crop.description != null && crop.description!.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: Text(
                  'Notes: "${crop.description}"',
                  style: const TextStyle(
                      fontSize: 12,
                      fontStyle: FontStyle.italic,
                      color: AppColors.textBody),
                ),
              ),
            ],
            const SizedBox(height: 14),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 8,
              children: [
                Text(
                  crop.harvestDate.isNotEmpty
                      ? 'Harvest: ${DateTime.tryParse(crop.harvestDate)?.toLocal().toString().split(' ')[0] ?? crop.harvestDate}'
                      : 'Fresh Harvest',
                  style: const TextStyle(
                      fontSize: 11, color: AppColors.textSubtle),
                ),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    OutlinedButton.icon(
                      onPressed: crop.status != 'AVAILABLE'
                          ? null
                          : () {
                              _selectCropForFreight(crop);
                              _tabController.animateTo(1);
                            },
                      icon: const Icon(Icons.local_shipping_outlined, size: 16),
                      label: const Text('Book Freight'),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 8),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      icon: const Icon(Icons.edit_outlined,
                          size: 20, color: AppColors.infoBlue),
                      tooltip: 'Edit Produce',
                      onPressed: ['AVAILABLE', 'INACTIVE'].contains(crop.status)
                          ? () => _showCropDialog(existingCrop: crop)
                          : null,
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_outline_rounded,
                          size: 20, color: AppColors.errorRed),
                      tooltip: 'Delete Produce',
                      onPressed: crop.status == 'AVAILABLE'
                          ? () => _confirmDeleteCrop(crop)
                          : null,
                    ),
                  ],
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  // -------------------------------------------------------------
  // TAB 2: REQUEST TRANSPORT FREIGHT
  // -------------------------------------------------------------
  Widget _buildRequestFreightTab() {
    final availableCrops = _availableCrops
        .where((crop) => crop.cropId != null && crop.cropId!.isNotEmpty)
        .toList();
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
      child: MaxContentWidth(
        maxWidth: 720,
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const WorkspaceHeader(
                role: 'TRANSPORT REQUEST',
                name: 'Produce Freight Dispatch',
                detail:
                    'Select a load, choose your route and review the freight estimate.'),
            const SizedBox(height: 20),

            // Dispatch Request Form Card
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: AppColors.surfaceWhite,
                borderRadius: BorderRadius.circular(AppDimensions.radiusXl),
                border: Border.all(color: AppColors.borderLight),
                boxShadow: AppShadows.elevatedShadow,
              ),
              child: Form(
                key: _bookingFormKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Dispatch Details',
                      style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: AppColors.textDark),
                    ),
                    const SizedBox(height: 16),

                    // Crop Selection Dropdown — only AVAILABLE crops
                    if (availableCrops.isNotEmpty) ...[
                      DropdownButtonFormField<String>(
                        initialValue:
                            _selectedFreightCrop?.id ?? availableCrops.first.id,
                        isExpanded: true,
                        itemHeight: null,
                        decoration: const InputDecoration(
                          labelText: 'Select Crop Produce *',
                          prefixIcon: Icon(Icons.eco_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        selectedItemBuilder: (BuildContext context) {
                          return availableCrops.map((c) {
                            return Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                '${c.cropType} — ${_formatQuantity(c.quantityInUnit)} ${c.unit} (${c.location})',
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w500,
                                  color: AppColors.textDark,
                                ),
                              ),
                            );
                          }).toList();
                        },
                        items: availableCrops.map((c) {
                          return DropdownMenuItem<String>(
                            value: c.id,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          c.cropType,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 14,
                                            color: AppColors.textDark,
                                          ),
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: AppColors.successLight,
                                          borderRadius:
                                              BorderRadius.circular(4),
                                        ),
                                        child: const Text(
                                          'AVAILABLE',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w700,
                                            color: AppColors.successGreen,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '${_formatQuantity(c.quantityInUnit)} ${c.unit} • ${c.location} • ₹${_formatPrice(c.askingPricePerKg)}/${c.unit}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textMuted,
                                    ),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                        onChanged: (cropId) {
                          if (cropId != null) {
                            final selected = availableCrops.firstWhere(
                              (c) => c.id == cropId,
                            );
                            _selectCropForFreight(selected);
                          }
                        },
                      ),
                      const SizedBox(height: 16),
                    ] else ...[
                      Container(
                        padding: const EdgeInsets.all(AppDimensions.spacingMd),
                        decoration: BoxDecoration(
                          color: AppColors.warningLight,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                          border: Border.all(
                              color: AppColors.warningAmber
                                  .withValues(alpha: 0.4)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.info_outline_rounded,
                                color: AppColors.warningAmber, size: 20),
                            const SizedBox(width: 10),
                            const Expanded(
                              child: Text(
                                'No AVAILABLE crops to book freight for. '
                                'List a new crop on the "My Produce" tab first.',
                                style: TextStyle(
                                    fontSize: 13,
                                    color: AppColors.warningAmber),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                    ],

                    // Origin (Pickup Location)
                    TextFormField(
                      controller: _pickupController,
                      decoration: const InputDecoration(
                        labelText: 'Farm Pickup Location (Origin) *',
                        hintText: 'e.g. Harugeri Farm, Belagavi, Karnataka',
                        prefixIcon: Icon(Icons.pin_drop_rounded,
                            color: AppColors.primaryGreen),
                      ),
                      validator: (v) => v == null || v.trim().isEmpty
                          ? 'Enter pickup location'
                          : null,
                      onChanged: (_) => _recalculateFareEstimate(),
                    ),
                    const SizedBox(height: 16),

                    // Destination (Depot/Market)
                    TextFormField(
                      controller: _destController,
                      decoration: const InputDecoration(
                        labelText: 'Delivery Destination Terminal *',
                        hintText: 'e.g. Bengaluru Fresh Produce Hub',
                        prefixIcon: Icon(Icons.location_on_rounded,
                            color: AppColors.infoBlue),
                      ),
                      validator: (v) => v == null || v.trim().isEmpty
                          ? 'Enter destination depot'
                          : null,
                      onChanged: (_) => _recalculateFareEstimate(),
                    ),
                    const SizedBox(height: 16),

                    // Cargo Weight & Vehicle Required Row
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final vehicleOptions =
                            _requiresRefrigeration(_selectedFreightCrop)
                                ? _vehicleOptions
                                    .where((type) => type
                                        .toLowerCase()
                                        .contains('refrigerated'))
                                    .toList()
                                : _vehicleOptions;
                        final weightField = TextFormField(
                          controller: _weightController,
                          keyboardType: const TextInputType.numberWithOptions(
                              decimal: true),
                          decoration: const InputDecoration(
                            labelText: 'Cargo Weight (kg) *',
                            prefixIcon: Icon(Icons.scale_rounded,
                                color: AppColors.primaryGreen),
                          ),
                          validator: (v) {
                            if (v == null || v.trim().isEmpty)
                              return 'Enter weight';
                            final val = double.tryParse(v);
                            if (val == null || !val.isFinite || val < 100)
                              return 'Minimum 100 kg';
                            if (val >
                                (_selectedFreightCrop?.availableQuantityKg ??
                                    0)) return 'Exceeds available weight';
                            return null;
                          },
                          onChanged: (value) {
                            _updateVehicleRecommendation(
                                double.tryParse(value));
                            _recalculateFareEstimate();
                          },
                        );
                        final vehicleField = DropdownButtonFormField<String>(
                          initialValue: _effectiveVehicleType(),
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'Vehicle Type',
                            prefixIcon: Icon(Icons.local_shipping_outlined,
                                color: AppColors.primaryGreen),
                          ),
                          items: vehicleOptions
                              .map((v) => DropdownMenuItem(
                                    value: v,
                                    child: Text(v,
                                        overflow: TextOverflow.ellipsis),
                                  ))
                              .toList(),
                          onChanged: (val) {
                            if (val != null) {
                              setState(() {
                                _selectedVehicleType = val;
                                _vehicleTypeChosenManually = true;
                              });
                              _recalculateFareEstimate();
                            }
                          },
                        );
                        if (constraints.maxWidth < 520) {
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              weightField,
                              const SizedBox(height: 16),
                              vehicleField,
                            ],
                          );
                        }
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(child: weightField),
                            const SizedBox(width: 12),
                            Expanded(child: vehicleField),
                          ],
                        );
                      },
                    ),
                    const SizedBox(height: 16),

                    // Target Delivery Date Picker
                    InkWell(
                      onTap: () async {
                        final picked = await showDatePicker(
                          context: context,
                          initialDate: _targetDeliveryDate,
                          firstDate: DateTime.now(),
                          lastDate:
                              DateTime.now().add(const Duration(days: 90)),
                        );
                        if (picked != null) {
                          setState(() => _targetDeliveryDate = picked);
                        }
                      },
                      child: InputDecorator(
                        decoration: const InputDecoration(
                          labelText: 'Required Target Delivery Date',
                          prefixIcon: Icon(Icons.calendar_today_rounded,
                              color: AppColors.primaryGreen),
                          suffixIcon: Icon(Icons.arrow_drop_down),
                        ),
                        child: Text(
                            '${_targetDeliveryDate.day}/${_targetDeliveryDate.month}/${_targetDeliveryDate.year}'),
                      ),
                    ),
                    const SizedBox(height: 20),

                    // Live Automated Fare Calculation Box
                    Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppColors.lightGreen,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                          border: Border.all(
                              color: AppColors.primaryGreen
                                  .withValues(alpha: 0.3)),
                        ),
                        child: LayoutBuilder(
                          builder: (context, constraints) {
                            final tariffDescription = Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('Estimated Transport Tariff',
                                    style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 13,
                                        color: AppColors.textDark)),
                                const SizedBox(height: 2),
                                Text(
                                    _fareEstimateError ??
                                        'Based on distance, weight & vehicle tariff rules',
                                    style: TextStyle(
                                        fontSize: 11,
                                        color: _fareEstimateError == null
                                            ? AppColors.textMuted
                                            : AppColors.errorRed)),
                              ],
                            );
                            final fare = _isEstimatingFare
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: AppColors.primaryGreen))
                                : Text(
                                    _fareEstimateAvailable
                                        ? '${String.fromCharCode(0x20B9)}${_estimatedFare.toStringAsFixed(2)}'
                                        : _fareEstimateError != null
                                            ? 'Unavailable'
                                            : 'Quote pending',
                                    textAlign: TextAlign.right,
                                    style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 22,
                                        color: AppColors.primaryGreen,
                                        letterSpacing: -0.5),
                                  );
                            if (constraints.maxWidth < 360) {
                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  tariffDescription,
                                  const SizedBox(height: 8),
                                  Align(
                                      alignment: Alignment.centerRight,
                                      child: fare)
                                ],
                              );
                            }
                            return Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(child: tariffDescription),
                                const SizedBox(width: 12),
                                fare
                              ],
                            );
                          },
                        )),
                    const SizedBox(height: 24),

                    // Submit Button
                    ElevatedButton(
                      onPressed:
                          _isSubmittingRequest ? null : _handleFreightSubmit,
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                        backgroundColor: AppColors.primaryGreen,
                      ),
                      child: _isSubmittingRequest
                          ? const Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                      color: Colors.white, strokeWidth: 2.2),
                                ),
                                SizedBox(width: 12),
                                Text('Submitting Request...'),
                              ],
                            )
                          : const Text('Submit Freight Request'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // -------------------------------------------------------------
  // TAB 3: BOOKING HISTORY & REAL-TIME TRACKING
  // -------------------------------------------------------------
  Widget _buildBookingsTab() {
    final groups = <String, List<TransportBooking>>{
      'Pending Requests': [],
      'Confirmed Bookings': [],
      'Active Shipments': [],
      'Delivered': [],
      'Cancelled': [],
    };
    for (final booking in _bookings) {
      final status = booking.status.toUpperCase();
      final trip =
          _trips.where((item) => item.bookingId == booking.id).firstOrNull;
      if (status == 'CANCELLED' || status == 'REJECTED') {
        groups['Cancelled']!.add(booking);
      } else if (status == 'DELIVERED' || trip?.status == 'COMPLETED') {
        groups['Delivered']!.add(booking);
      } else if (trip != null ||
          ['IN_TRANSIT', 'ASSIGNED', 'IN_PROGRESS'].contains(status)) {
        groups['Active Shipments']!.add(booking);
      } else if (['CONFIRMED', 'ACCEPTED', 'BOOKED'].contains(status)) {
        groups['Confirmed Bookings']!.add(booking);
      } else {
        groups['Pending Requests']!.add(booking);
      }
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
        child: MaxContentWidth(
          maxWidth: 1200,
          padding: EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionHeader(
                title: 'Transport Booking History',
                subtitle:
                    'Track active dispatches, driver assignments and delivery confirmations.',
                trailing: Text(
                  '${_bookings.length} requests',
                  style: const TextStyle(
                      color: AppColors.textMuted,
                      fontSize: 13,
                      fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(height: 12),
              if (_loading)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.all(48.0),
                    child: CircularProgressIndicator(
                        color: AppColors.primaryGreen),
                  ),
                )
              else if (_errorMessage != null)
                AppErrorState(
                  message: _errorMessage!,
                  onRetry: _loadData,
                )
              else if (_bookings.isEmpty)
                AppEmptyState(
                  title: 'No transport bookings yet',
                  message:
                      'Submit a freight dispatch request to transport your harvest to regional terminals.',
                  icon: Icons.local_shipping_outlined,
                  actionLabel: 'Request Freight',
                  onAction: () => _tabController.animateTo(1),
                )
              else
                for (final entry in groups.entries)
                  if (entry.value.isNotEmpty) ...[
                    Padding(
                      padding: const EdgeInsets.only(top: 16, bottom: 8),
                      child: Text(entry.key,
                          style: const TextStyle(
                              fontSize: 17, fontWeight: FontWeight.bold)),
                    ),
                    for (final booking in entry.value)
                      _buildBookingCard(booking),
                  ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBookingCard(TransportBooking booking) {
    final requestId = booking.requestId ?? booking.id;
    final bookingQuotes =
        _quotations[requestId] ?? _quotations[booking.id] ?? [];
    final acceptedQuote = bookingQuotes
        .where((quote) =>
            (quote['status'] ?? '').toString().toUpperCase() == 'ACCEPTED' &&
            quote['proposedPrice'] is num)
        .firstOrNull;
    final pendingQuotes = bookingQuotes
        .where((quote) =>
            (quote['status'] ?? '').toString().toUpperCase() == 'PENDING' &&
            quote['proposedPrice'] is num)
        .toList();
    final tariffAmount = booking.agreedCost ??
        (acceptedQuote?['proposedPrice'] as num?)?.toDouble() ??
        (pendingQuotes.isNotEmpty
            ? (pendingQuotes.first['proposedPrice'] as num).toDouble()
            : null) ??
        (booking.estimatedCost > 0 ? booking.estimatedCost : null) ??
        _tariffEstimates[requestId];
    final tariffLabel = booking.agreedCost != null || acceptedQuote != null
        ? 'Agreed price'
        : pendingQuotes.isNotEmpty
            ? 'Quotation'
            : 'Estimated tariff';
    final matchedTrip =
        _trips.where((t) => t.bookingId == booking.id).firstOrNull;
    final isDelivered = booking.status.toUpperCase() == 'DELIVERED' ||
        matchedTrip?.status == 'COMPLETED';
    final isInTransit = booking.status.toUpperCase() == 'IN_TRANSIT';
    final invoice = matchedTrip == null
        ? null
        : _invoices.where((item) {
            final rawTrip = item['tripId'];
            final tripId =
                rawTrip is Map ? (rawTrip['id'] ?? rawTrip['_id']) : rawTrip;
            return tripId?.toString() == matchedTrip.id;
          }).firstOrNull;

    // Resolve the real trip assignment for this booking (if dispatched yet)

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: isDelivered
                              ? AppColors.successLight
                              : isInTransit
                                  ? AppColors.infoLight
                                  : AppColors.surfaceMuted,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                        ),
                        child: Icon(
                          isDelivered
                              ? Icons.task_alt_rounded
                              : isInTransit
                                  ? Icons.local_shipping_rounded
                                  : Icons.route_rounded,
                          color: isDelivered
                              ? AppColors.successGreen
                              : isInTransit
                                  ? AppColors.infoBlue
                                  : AppColors.textBody,
                          size: 22,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${booking.origin} ➔ ${booking.destination}',
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.bold,
                                color: AppColors.textDark,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              booking.cropName != null
                                  ? 'Cargo: ${booking.cropName}'
                                  : 'Produce Freight Booking',
                              style: const TextStyle(
                                  fontSize: 12, color: AppColors.textMuted),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                StatusBadge(status: booking.status),
              ],
            ),
            const Divider(height: 24),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Weight & Vehicle',
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        '${booking.totalWeightKg.toStringAsFixed(0)} kg • ${booking.vehicleTypeRequired}',
                        style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textDark),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(tariffLabel,
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        tariffAmount == null
                            ? 'Unavailable'
                            : '\u20b9${tariffAmount.toStringAsFixed(0)}',
                        style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryGreen),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (booking.driverName != null ||
                matchedTrip?.driverName != null) ...[
              const SizedBox(height: 10),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.infoLight,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.drive_eta_rounded,
                        size: 16, color: AppColors.infoBlue),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        'Driver: ${matchedTrip?.driverName ?? booking.driverName} (${matchedTrip?.vehiclePlate ?? booking.vehiclePlate ?? 'Assigned Vehicle'})',
                        style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: AppColors.infoBlue),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (booking.providerName != null) ...[
              const SizedBox(height: 8),
              Text('Transport provider: ${booking.providerName}',
                  style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textBody)),
            ],
            if (matchedTrip != null &&
                (matchedTrip.deliveredQuantityKg != null ||
                    matchedTrip.deliveryProofUrl != null)) ...[
              const SizedBox(height: 10),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.successLight,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Driver delivery proof',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    if (matchedTrip.deliveredQuantityKg != null)
                      Text(
                          'Delivered quantity: ${matchedTrip.deliveredQuantityKg!.toStringAsFixed(1)} kg'),
                    if (matchedTrip.deliveryConfirmedAt != null)
                      Text(
                          'Completed: ${DateTime.tryParse(matchedTrip.deliveryConfirmedAt!)?.toLocal() ?? matchedTrip.deliveryConfirmedAt}'),
                    if (matchedTrip.deliveryRemarks?.isNotEmpty ?? false)
                      Text('Remarks: ${matchedTrip.deliveryRemarks}'),
                    if (matchedTrip.deliveryProofUrl?.isNotEmpty ?? false)
                      SelectableText('Proof: ${matchedTrip.deliveryProofUrl}'),
                  ],
                ),
              ),
            ],
            if (isDelivered && invoice != null) ...[
              const SizedBox(height: 10),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.successLight,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Invoice',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    Text(
                        'Invoice ${invoice['invoiceNumber'] ?? invoice['id'] ?? invoice['_id']}'),
                    if (invoice['totalAmount'] is num)
                      Text(
                          'Total: ₹${(invoice['totalAmount'] as num).toStringAsFixed(2)}'),
                    if (invoice['status'] != null)
                      Text('Status: ${invoice['status']}'),
                    if ((invoice['podUrl'] ?? invoice['proofOfDeliveryUrl'])
                        is String)
                      SelectableText(
                          'Delivery proof: ${invoice['podUrl'] ?? invoice['proofOfDeliveryUrl']}'),
                  ],
                ),
              ),
            ],
            if (bookingQuotes.isNotEmpty) ...[
              const SizedBox(height: 10),
              for (final quote in bookingQuotes) ...[
                if ((quote['status'] ?? '').toString().toUpperCase() ==
                    'PENDING')
                  Card(
                    color: AppColors.lightGreen,
                    child: Padding(
                      padding: const EdgeInsets.all(10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${(quote['providerId'] is Map ? quote['providerId']['companyName'] : 'Transport provider')}: ₹${(quote['proposedPrice'] as num?)?.toStringAsFixed(0) ?? '—'}',
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          Wrap(children: [
                            TextButton(
                              onPressed: () => _handleQuotationAction(
                                  quote['id'] ?? quote['_id'], 'ACCEPTED'),
                              child: const Text('Accept and book'),
                            ),
                            TextButton(
                              onPressed: () => _handleQuotationAction(
                                  quote['id'] ?? quote['_id'], 'REJECTED'),
                              child: const Text('Reject'),
                            ),
                          ]),
                        ],
                      ),
                    ),
                  ),
              ],
            ],
            if (_providerRejections[requestId]?.isNotEmpty ?? false) ...[
              const SizedBox(height: 10),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.warningLight,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Provider responses',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final rejection
                        in _providerRejections[requestId]!) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${rejection['providerName'] ?? 'Transport provider'} declined this request.',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      Text(
                        'Reason: ${(rejection['reason'] as String?)?.trim().isNotEmpty == true ? rejection['reason'] : 'No reason provided'}',
                      ),
                      if (rejection['createdAt'] != null)
                        Text(
                            'Response date: ${DateTime.tryParse('${rejection['createdAt']}')?.toLocal().toString().split(' ').first ?? rejection['createdAt']}'),
                    ],
                    const SizedBox(height: 4),
                    Text('Request status remains ${booking.status}.'),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 14),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 8,
              children: [
                Text(
                  isDelivered
                      ? 'Delivery Completed'
                      : booking.targetDeliveryDate != null
                          ? 'Target Delivery: ${DateTime.tryParse(booking.targetDeliveryDate!)?.toLocal().toString().split(' ')[0] ?? booking.targetDeliveryDate}'
                          : 'Scheduled Transit',
                  style: const TextStyle(
                      fontSize: 11, color: AppColors.textSubtle),
                ),
                if (!isDelivered &&
                    matchedTrip != null &&
                    [
                      'ASSIGNED',
                      'EN_ROUTE_PICKUP',
                      'AT_PICKUP',
                      'PICKED_UP',
                      'IN_TRANSIT',
                      'ARRIVED',
                      'AT_DELIVERY'
                    ].contains(matchedTrip.status))
                  Tooltip(
                    message: 'Open live tracking',
                    child: ElevatedButton.icon(
                      icon: const Icon(Icons.gps_fixed_rounded, size: 16),
                      label: const Text('Track Live'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primaryGreen,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 8),
                      ),
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                LiveTrackingScreen(tripId: matchedTrip.id),
                          ),
                        );
                      },
                    ),
                  ),
                if (['DRAFT', 'OPEN', 'MATCHED']
                        .contains(booking.status.toUpperCase()) ||
                    (['PENDING', 'CONFIRMED', 'ACCEPTED']
                            .contains(booking.status.toUpperCase()) &&
                        matchedTrip == null))
                  TextButton.icon(
                    onPressed: () => _handleCancelRequest(booking),
                    icon: const Icon(Icons.cancel_outlined),
                    label: const Text('Cancel request'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _handleQuotationAction(
      dynamic quotationId, String status) async {
    final token = Provider.of<AuthService>(context, listen: false).token;
    if (token == null || quotationId is! String) return;
    try {
      await ApiService.updateQuotationStatus(token, quotationId, status);
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(status == 'ACCEPTED'
              ? 'Quotation accepted. Booking confirmed.'
              : 'Quotation rejected.'),
        ));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Unable to update quotation: $error')));
      }
    }
  }

  Future<void> _handleCancelRequest(TransportBooking booking) async {
    final token = Provider.of<AuthService>(context, listen: false).token;
    if (token == null) return;
    try {
      if (booking.requestId == booking.id) {
        await ApiService.cancelTransportRequest(
            token, booking.id, 'Cancelled by farmer');
      } else {
        await ApiService.updateBookingStatus(token, booking.id, 'CANCELLED',
            reason: 'Cancelled by farmer');
      }
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Transport request cancelled.')));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Unable to cancel request: $error')));
      }
    }
  }
}
