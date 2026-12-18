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
  List<TransportBooking> _bookings = [];
  List<TripAssignment> _trips = [];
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
  DateTime _targetDeliveryDate = DateTime.now().add(const Duration(days: 1));
  double _estimatedFare = 0;
  bool _isEstimatingFare = false;
  bool _isSubmittingBooking = false;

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
      final crops = await ApiService.getCrops(token);
      final bookings = await ApiService.getBookings(token);
      final trips = await ApiService.getTrips(token)
          .catchError((_) => <TripAssignment>[]);

      if (mounted) {
        setState(() {
          _crops = crops;
          _bookings = bookings;
          _trips = trips;
          _loading = false;

          // Auto-select first available crop for freight tab if none selected
          final availCrops =
              crops.where((c) => c.status == 'AVAILABLE').toList();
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
      _weightController.text = crop.quantityKg.toStringAsFixed(0);
    });
    _recalculateFareEstimate();
  }

  Future<void> _recalculateFareEstimate() async {
    final weight = double.tryParse(_weightController.text.trim()) ?? 1000.0;
    if (weight <= 0) return;

    setState(() => _isEstimatingFare = true);
    try {
      final fare = await ApiService.calculatePricingEstimate(
        token: Provider.of<AuthService>(context, listen: false).token!,
        weightKg: weight,
        vehicleType: _selectedVehicleType,
        origin: _pickupController.text.trim(),
        destination: _destController.text.trim(),
      );
      if (mounted) {
        setState(() {
          _estimatedFare = fare;
          _isEstimatingFare = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isEstimatingFare = false);
      }
    }
  }

  Future<void> _handleFreightSubmit() async {
    if (_bookingFormKey.currentState!.validate()) {
      final token = Provider.of<AuthService>(context, listen: false).token;
      if (token == null) return;

      setState(() => _isSubmittingBooking = true);
      try {
        final weight = double.parse(_weightController.text.trim());
        await ApiService.createBooking(token, {
          'cropListingId': _selectedFreightCrop?.id,
          'cropId': _selectedFreightCrop?.cropId,
          'pickupLocation': _pickupController.text.trim(),
          'destinationLocation': _destController.text.trim(),
          'estimatedWeight': weight,
          'requiredVehicleType': _selectedVehicleType,
          'estimatedPrice': _estimatedFare,
          'targetDeliveryDate': _targetDeliveryDate.toIso8601String(),
        });

        if (mounted) {
          setState(() => _isSubmittingBooking = false);
          _loadData();
          _tabController.animateTo(2); // Jump to Bookings tab
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Row(
                children: [
                  Icon(Icons.check_circle_outline_rounded,
                      color: Colors.white, size: 20),
                  SizedBox(width: 10),
                  Text('Freight request submitted! Transporters notified.'),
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
          setState(() => _isSubmittingBooking = false);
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
    final typeCtrl = TextEditingController(text: existingCrop?.cropType ?? '');
    final qtyCtrl = TextEditingController(
        text: existingCrop != null
            ? existingCrop.quantityKg.toStringAsFixed(0)
            : '');
    final priceCtrl = TextEditingController(
        text: existingCrop != null
            ? _formatPrice(existingCrop.askingPricePerKg)
            : '');
    final locationCtrl =
        TextEditingController(text: existingCrop?.location ?? '');
    final notesCtrl =
        TextEditingController(text: existingCrop?.description ?? '');

    String selectedUnit = existingCrop?.unit ?? 'kg';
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
                      TextFormField(
                        controller: typeCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Crop Produce Variety *',
                          hintText: 'e.g. Maize (Grade A) or Sharbati Wheat',
                          prefixIcon: Icon(Icons.grass_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        validator: (v) => v == null || v.trim().isEmpty
                            ? 'Please enter crop produce name'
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
                                value: 'RESERVED',
                                child: Text('Reserved / In Transit',
                                    overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(
                                value: 'SOLD',
                                child: Text('Sold & Delivered',
                                    overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(
                                value: 'CANCELLED',
                                child: Text('Cancelled',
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

                    final cropData = {
                      'cropType': typeCtrl.text.trim(),
                      'name': typeCtrl.text.trim(),
                      'quantityKg': double.parse(qtyCtrl.text.trim()),
                      'quantity': double.parse(qtyCtrl.text.trim()),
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

                      if (mounted) {
                        Navigator.pop(ctx);
                        _loadData();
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
        if (mounted) {
          _loadData();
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
  List<CropListing> get _availableCrops =>
      _crops.where((c) => c.status.toUpperCase() == 'AVAILABLE').toList();

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: const Text('Farmer Produce Dashboard'),
        backgroundColor: AppColors.primaryGreen,
        actions: [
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
          controller: _tabController,
          indicatorColor: Colors.white,
          indicatorWeight: 3,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          labelStyle:
              const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
          tabs: const [
            Tab(icon: Icon(Icons.eco_rounded), text: 'My Produce'),
            Tab(
                icon: Icon(Icons.local_shipping_rounded),
                text: 'Request Freight'),
            Tab(icon: Icon(Icons.history_edu_rounded), text: 'Bookings'),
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
              // Welcome & Farmer Profile Header Card
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppColors.primaryGreen, AppColors.secondaryGreen],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
                  boxShadow: AppShadows.cardShadow,
                ),
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 16,
                  runSpacing: 14,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.2),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.agriculture_rounded,
                              color: Colors.white, size: 30),
                        ),
                        const SizedBox(width: 14),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              crossAxisAlignment: WrapCrossAlignment.center,
                              spacing: 8,
                              runSpacing: 4,
                              children: [
                                Text(
                                  user?.fullName != null &&
                                          user!.fullName.isNotEmpty
                                      ? user.fullName
                                      : 'Ramesh Patil',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 17,
                                    letterSpacing: -0.3,
                                  ),
                                ),
                                const StatusBadge(
                                  status: 'FARMER',
                                  customLabel: 'Verified Producer',
                                  customColor: Colors.white,
                                  size: StatusBadgeSize.small,
                                ),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              user?.phone != null
                                  ? 'Registered Farm • ${user.phone}'
                                  : 'Registered Farm • +919000000002',
                              style: const TextStyle(
                                  color: Colors.white70, fontSize: 12),
                            ),
                          ],
                        ),
                      ],
                    ),
                    ElevatedButton.icon(
                      onPressed: () => _showCropDialog(),
                      icon: const Icon(Icons.add_rounded, size: 18),
                      label: const Text('List Produce'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: AppColors.primaryGreen,
                        elevation: 0,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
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
                    value: '${_crops.length} Items',
                    icon: Icons.eco_rounded,
                    color: AppColors.primaryGreen,
                    subtitle: 'Published on regional marketplace',
                  ),
                  AppStatCard(
                    title: 'Active Freight Dispatches',
                    value: '$_activeBookingsCount Bookings',
                    icon: Icons.local_shipping_rounded,
                    color: AppColors.infoBlue,
                    subtitle: '${_bookings.length} total transport requests',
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
                            color: AppColors.textDark,
                            fontSize: 13,
                            fontWeight: FontWeight.w600),
                        items: const [
                          DropdownMenuItem(
                              value: 'ALL', child: Text('All Listings')),
                          DropdownMenuItem(
                              value: 'AVAILABLE', child: Text('Available')),
                          DropdownMenuItem(
                              value: 'RESERVED', child: Text('Reserved')),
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
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: filteredCrops.length,
                  itemBuilder: (ctx, idx) => _buildCropCard(filteredCrops[idx]),
                ),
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
                        child: const Icon(Icons.eco_rounded,
                            color: AppColors.primaryGreen, size: 24),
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
                        '${crop.quantityKg.toStringAsFixed(0)} ${crop.unit}',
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
                        '₹${_formatPrice(crop.askingPricePerKg)}/${crop.unit}',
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
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () {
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
                      onPressed: () => _showCropDialog(existingCrop: crop),
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_outline_rounded,
                          size: 20, color: AppColors.errorRed),
                      tooltip: 'Delete Produce',
                      onPressed: () => _confirmDeleteCrop(crop),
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
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 20.0),
      child: MaxContentWidth(
        maxWidth: 720,
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Overview Banner
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppColors.secondaryGreen, AppColors.primaryGreen],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
                boxShadow: AppShadows.cardShadow,
              ),
              child: const Row(
                children: [
                  CircleAvatar(
                    backgroundColor: Colors.white24,
                    radius: 24,
                    child: Icon(Icons.local_shipping_rounded,
                        color: Colors.white, size: 28),
                  ),
                  SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Produce Freight Dispatch',
                          style: TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                              fontSize: 18),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Automated tariff calculation & direct assignment to verified drivers.',
                          style: TextStyle(color: Colors.white70, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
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
                    if (_availableCrops.isNotEmpty) ...[
                      DropdownButtonFormField<String>(
                        initialValue: _selectedFreightCrop?.id ??
                            _availableCrops.first.id,
                        isExpanded: true,
                        itemHeight: null,
                        decoration: const InputDecoration(
                          labelText: 'Select Crop Produce *',
                          prefixIcon: Icon(Icons.eco_rounded,
                              color: AppColors.primaryGreen),
                        ),
                        selectedItemBuilder: (BuildContext context) {
                          return _availableCrops.map((c) {
                            return Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                '${c.cropType} — ${c.quantityKg.toStringAsFixed(0)} ${c.unit} (${c.location})',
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
                        items: _availableCrops.map((c) {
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
                                    '${c.quantityKg.toStringAsFixed(0)} ${c.unit} • ${c.location} • ₹${_formatPrice(c.askingPricePerKg)}/${c.unit}',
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
                            final selected = _availableCrops.firstWhere(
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
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          flex: 1,
                          child: TextFormField(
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
                              if (val == null || val <= 0) return 'Must be > 0';
                              return null;
                            },
                            onChanged: (_) => _recalculateFareEstimate(),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          flex: 1,
                          child: DropdownButtonFormField<String>(
                            initialValue: _selectedVehicleType,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              labelText: 'Vehicle Type',
                              prefixIcon: Icon(Icons.local_shipping_outlined,
                                  color: AppColors.primaryGreen),
                            ),
                            items: _vehicleOptions
                                .map((v) => DropdownMenuItem(
                                      value: v,
                                      child: Text(v,
                                          overflow: TextOverflow.ellipsis),
                                    ))
                                .toList(),
                            onChanged: (val) {
                              if (val != null) {
                                setState(() => _selectedVehicleType = val);
                                _recalculateFareEstimate();
                              }
                            },
                          ),
                        ),
                      ],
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
                            color:
                                AppColors.primaryGreen.withValues(alpha: 0.3)),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Estimated Transport Tariff',
                                  style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13,
                                      color: AppColors.textDark),
                                ),
                                SizedBox(height: 2),
                                Text(
                                  'Based on distance, weight & vehicle tariff rules',
                                  style: TextStyle(
                                      fontSize: 11, color: AppColors.textMuted),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 12),
                          _isEstimatingFare
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: AppColors.primaryGreen),
                                )
                              : Text(
                                  '₹${_estimatedFare.toStringAsFixed(0)}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 22,
                                    color: AppColors.primaryGreen,
                                    letterSpacing: -0.5,
                                  ),
                                ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),

                    // Submit Button
                    ElevatedButton(
                      onPressed:
                          _isSubmittingBooking ? null : _handleFreightSubmit,
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                        backgroundColor: AppColors.primaryGreen,
                      ),
                      child: _isSubmittingBooking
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
                                Text('Dispatching Request...'),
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
                ListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: _bookings.length,
                  itemBuilder: (ctx, idx) => _buildBookingCard(_bookings[idx]),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBookingCard(TransportBooking booking) {
    final isDelivered = booking.status.toUpperCase() == 'DELIVERED';
    final isInTransit = booking.status.toUpperCase() == 'IN_TRANSIT';

    // Resolve the real trip assignment for this booking (if dispatched yet)
    TripAssignment? matchedTrip;
    for (final t in _trips) {
      if (t.bookingId == booking.id) {
        matchedTrip = t;
        break;
      }
    }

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
                      const Text('Tariff',
                          style: TextStyle(
                              fontSize: 11, color: AppColors.textSubtle)),
                      const SizedBox(height: 2),
                      Text(
                        '₹${booking.estimatedCost.toStringAsFixed(0)}',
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
            if (booking.driverName != null) ...[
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
                        'Driver: ${booking.driverName} (${booking.vehiclePlate ?? 'Assigned Vehicle'})',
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
            const SizedBox(height: 14),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 8,
              children: [
                Text(
                  booking.targetDeliveryDate != null
                      ? 'Target Delivery: ${DateTime.tryParse(booking.targetDeliveryDate!)?.toLocal().toString().split(' ')[0] ?? booking.targetDeliveryDate}'
                      : 'Scheduled Transit',
                  style: const TextStyle(
                      fontSize: 11, color: AppColors.textSubtle),
                ),
                Tooltip(
                  message: matchedTrip == null
                      ? 'No active trip assigned yet'
                      : 'Open live tracking',
                  child: ElevatedButton.icon(
                    icon: const Icon(Icons.gps_fixed_rounded, size: 16),
                    label: const Text('Track Live'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primaryGreen,
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 8),
                    ),
                    onPressed: matchedTrip == null
                        ? null
                        : () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) =>
                                    LiveTrackingScreen(tripId: matchedTrip!.id),
                              ),
                            );
                          },
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
