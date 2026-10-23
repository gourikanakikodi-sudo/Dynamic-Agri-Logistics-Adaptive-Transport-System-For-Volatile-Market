import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/match.dart';
import '../../services/matching_service.dart';
import '../../services/booking_service.dart';
import '../../shared/empty_state.dart';
import 'booking_details_screen.dart';

class MatchingResultsScreen extends StatefulWidget {
  final String requestId;
  const MatchingResultsScreen({super.key, required this.requestId});
  @override
  State<MatchingResultsScreen> createState() => _State();
}

class _State extends State<MatchingResultsScreen> {
  List<MatchRecommendation> _results = [];
  bool _loading = true;
  String? _error;
  String _mode = 'MULTIFACTOR';
  String? _bookingLoading; // vehicleId being booked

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
    final res =
        await MatchingService.getRecommendations(widget.requestId, mode: _mode);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _results = MatchingService.parseRecommendations(res['data']);
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  Future<void> _book(MatchRecommendation match) async {
    if (match.vehicleId == null) return;
    setState(() => _bookingLoading = match.vehicleId);
    final res = await BookingService.createBooking(
      requestId: widget.requestId,
      vehicleId: match.vehicleId!,
      matchingMode: _mode,
    );
    if (!mounted) return;
    setState(() => _bookingLoading = null);
    if (res['ok'] == true) {
      final bookingId = (res['data'] as Map<String, dynamic>?)?['booking']
              ?['_id']
          ?.toString();
      if (bookingId != null && mounted) {
        Navigator.pushReplacement(
            context,
            MaterialPageRoute(
                builder: (_) => BookingDetailsScreen(bookingId: bookingId)));
      } else if (mounted) {
        // Booking was created but bookingId not in response — go back so the
        // farmer can view the booking via My Requests → Request Details.
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Booking created! View it in My Requests.'),
          backgroundColor: AppTheme.primary,
          behavior: SnackBarBehavior.floating,
        ));
        Navigator.pop(context, true); // signal parent to refresh
      }
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['message']?.toString() ?? 'Booking failed'),
        backgroundColor: AppTheme.error,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Vehicle Recommendations'),
        backgroundColor: AppTheme.surface,
        actions: [
          PopupMenuButton<String>(
            onSelected: (v) {
              setState(() => _mode = v);
              _load();
            },
            itemBuilder: (_) => [
              const PopupMenuItem(
                  value: 'MULTIFACTOR',
                  child: Text('Multi-Factor (Recommended)')),
              const PopupMenuItem(
                  value: 'NEAREST', child: Text('Nearest Vehicle')),
              const PopupMenuItem(
                  value: 'CHEAPEST', child: Text('Cheapest Vehicle')),
            ],
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(children: [
                Text(
                    _mode == 'MULTIFACTOR'
                        ? 'Smart'
                        : _mode == 'NEAREST'
                            ? 'Nearest'
                            : 'Cheapest',
                    style: const TextStyle(
                        color: AppTheme.primary,
                        fontSize: 13,
                        fontWeight: FontWeight.w600)),
                const Icon(Icons.arrow_drop_down, color: AppTheme.primary),
              ]),
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _results.isEmpty
                  ? const EmptyState(
                      icon: Icons.search_off,
                      title: 'No vehicles found',
                      subtitle:
                          'No vehicles meet the requirements for this request.',
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: _results.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 12),
                      itemBuilder: (_, i) => _MatchCard(
                        match: _results[i],
                        isBooking: _bookingLoading == _results[i].vehicleId,
                        onBook: () => _book(_results[i]),
                      ),
                    ),
    );
  }
}

class _MatchCard extends StatelessWidget {
  final MatchRecommendation match;
  final bool isBooking;
  final VoidCallback onBook;
  const _MatchCard(
      {required this.match, required this.isBooking, required this.onBook});

  @override
  Widget build(BuildContext context) {
    final score = match.overallScore;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
            color: match.rank == 1 ? AppTheme.primary : AppTheme.border,
            width: match.rank == 1 ? 1.5 : 1),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          if (match.rank == 1) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                  color: AppTheme.primaryLight,
                  borderRadius: BorderRadius.circular(12)),
              child: const Text('Best Match',
                  style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.primary)),
            ),
            const SizedBox(width: 8),
          ],
          Expanded(
              child: Text(match.companyName ?? 'Provider',
                  style: const TextStyle(
                      fontWeight: FontWeight.w600, fontSize: 15))),
          if (score != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                  color: _scoreColor(score).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(20)),
              child: Text('${score.toStringAsFixed(1)}%',
                  style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: _scoreColor(score),
                      fontSize: 14)),
            ),
        ]),
        const SizedBox(height: 8),
        Text(match.vehicleType?.replaceAll('_', ' ') ?? '',
            style:
                const TextStyle(color: AppTheme.textSecondary, fontSize: 13)),
        if (match.registrationNumber != null)
          Text(match.registrationNumber!,
              style:
                  const TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
        const SizedBox(height: 8),
        Row(children: [
          if (match.estimatedCost != null)
            _chip(Icons.currency_rupee,
                '₹${match.estimatedCost!.toStringAsFixed(0)}'),
          const SizedBox(width: 8),
          if (match.estimatedDistanceKm != null)
            _chip(Icons.route_outlined, '${match.estimatedDistanceKm} km'),
          const SizedBox(width: 8),
          if (match.capacity != null)
            _chip(Icons.scale_outlined, '${match.capacity!.weightTons}T'),
        ]),
        if (match.reason != null && match.mode == 'MULTIFACTOR') ...[
          const SizedBox(height: 8),
          Text(match.reason!,
              style: const TextStyle(
                  fontSize: 11, color: AppTheme.textSecondary, height: 1.4)),
        ],
        if (score != null &&
            match.scoreBreakdown.isNotEmpty &&
            match.mode == 'MULTIFACTOR') ...[
          const SizedBox(height: 10),
          _ScoreBreakdown(breakdown: match.scoreBreakdown),
        ],
        const SizedBox(height: 12),
        SizedBox(
          width: double.infinity,
          height: 44,
          child: ElevatedButton(
            onPressed: isBooking ? null : onBook,
            child: isBooking
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        color: Colors.white, strokeWidth: 2))
                : const Text('Select & Book'),
          ),
        ),
      ]),
    );
  }

  Widget _chip(IconData icon, String text) =>
      Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 13, color: AppTheme.textSecondary),
        const SizedBox(width: 3),
        Text(text,
            style:
                const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
      ]);

  Color _scoreColor(double s) => s >= 80
      ? AppTheme.primary
      : s >= 60
          ? const Color(0xFFF59E0B)
          : AppTheme.error;
}

class _ScoreBreakdown extends StatelessWidget {
  final Map<String, dynamic> breakdown;
  const _ScoreBreakdown({required this.breakdown});

  @override
  Widget build(BuildContext context) {
    final entries = breakdown.entries.where((e) => e.value is num).toList();
    if (entries.isEmpty) return const SizedBox.shrink();
    return Wrap(
        spacing: 6,
        runSpacing: 4,
        children: entries.map((e) {
          final val = (e.value as num).toDouble();
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
                color: const Color(0xFFF3F4F6),
                borderRadius: BorderRadius.circular(8)),
            child: Text('${_label(e.key)}: ${val.toStringAsFixed(0)}',
                style: const TextStyle(
                    fontSize: 10, color: AppTheme.textSecondary)),
          );
        }).toList());
  }

  String _label(String k) => k
      .replaceAll(RegExp(r'Score'), '')
      .replaceAll('_', ' ')
      .split(' ')
      .map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1)}')
      .join(' ')
      .trim();
}
