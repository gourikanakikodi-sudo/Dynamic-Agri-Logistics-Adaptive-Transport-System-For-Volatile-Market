import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/booking.dart';
import '../../services/booking_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import 'trip_tracking_screen.dart';

class BookingDetailsScreen extends StatefulWidget {
  final String bookingId;
  const BookingDetailsScreen({super.key, required this.bookingId});
  @override
  State<BookingDetailsScreen> createState() => _State();
}

class _State extends State<BookingDetailsScreen> {
  Booking? _booking;
  bool _loading = true;
  String? _error;
  bool _cancelling = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await BookingService.getBookingById(widget.bookingId);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _booking = Booking.fromJson(
            res['data']?['booking'] as Map<String, dynamic>? ??
                res['data'] as Map<String, dynamic>? ??
                {});
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  Future<void> _cancel() async {
    setState(() => _cancelling = true);
    final res = await BookingService.cancelBooking(widget.bookingId);
    if (!mounted) return;
    setState(() => _cancelling = false);
    if (res['ok'] == true) {
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(res['message']?.toString() ?? 'Cancel failed')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
          title: const Text('Booking Details'),
          backgroundColor: AppTheme.surface),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _buildBody(),
    );
  }

  Widget _buildBody() {
    final b = _booking!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
              color: AppTheme.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.border)),
          child:
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            const Text('Booking Status',
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            StatusBadge(b.status),
          ]),
        ),
        const SizedBox(height: 12),
        _card('Provider & Vehicle', [
          _info('Company', b.companyName ?? '—'),
          _info('Vehicle', b.vehicleType?.replaceAll('_', ' ') ?? '—'),
          _info('Reg No.', b.registrationNumber ?? '—'),
        ]),
        if (b.matchingScore != null || b.estimatedCost != null) ...[
          const SizedBox(height: 12),
          _card('Matching', [
            if (b.matchingScore != null)
              _info('Score', '${b.matchingScore!.toStringAsFixed(1)} / 100'),
            if (b.estimatedCost != null)
              _info('Est. Cost', '₹${b.estimatedCost!.toStringAsFixed(0)}'),
            _info('Mode', b.matchingMode ?? '—'),
          ]),
        ],
        if (b.rejectionReason != null || b.cancellationReason != null) ...[
          const SizedBox(height: 12),
          _card('Note', [
            if (b.rejectionReason != null)
              _info('Rejection', b.rejectionReason!),
            if (b.cancellationReason != null)
              _info('Cancelled', b.cancellationReason!),
          ]),
        ],
        const SizedBox(height: 24),
        // Actions
        if (b.tripId != null && b.tripId!.isNotEmpty && b.tripId != 'null')
          _btn('Track Trip', Icons.local_shipping_outlined, AppTheme.primary,
              () {
            Navigator.push(
                context,
                MaterialPageRoute(
                    builder: (_) => TripTrackingScreen(tripId: b.tripId!)));
          }),
        if (['PENDING', 'CONFIRMED'].contains(b.status)) ...[
          const SizedBox(height: 10),
          _btn('Cancel Booking', Icons.cancel_outlined, AppTheme.error, _cancel,
              loading: _cancelling),
        ],
        const SizedBox(height: 20),
      ]),
    );
  }

  Widget _btn(String label, IconData icon, Color color, VoidCallback onTap,
          {bool loading = false}) =>
      SizedBox(
          width: double.infinity,
          height: 50,
          child: ElevatedButton.icon(
            onPressed: loading ? null : onTap,
            icon: loading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        color: Colors.white, strokeWidth: 2))
                : Icon(icon, size: 18),
            label: Text(label),
            style: ElevatedButton.styleFrom(backgroundColor: color),
          ));

  Widget _card(String title, List<Widget> rows) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          const SizedBox(height: 10),
          ...rows,
        ]),
      );

  Widget _info(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 90,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textPrimary))),
        ]),
      );
}
