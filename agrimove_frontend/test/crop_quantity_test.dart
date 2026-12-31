import 'package:flutter_test/flutter_test.dart';
import 'package:farmer_logistics_mobile/models/crop.dart';

void main() {
  group('Crop listing unit conversion', () {
    test('kilograms are stored without conversion', () {
      expect(CropListing.quantityToKg(12.5, 'kg'), 12.5);
    });

    test('quintals convert to kilograms', () {
      expect(CropListing.quantityToKg(2.5, 'quintal'), 250);
    });

    test('tonnes convert to kilograms', () {
      expect(CropListing.quantityToKg(1.25, 'ton'), 1250);
    });

    test('stored kilograms display back in the selected unit', () {
      expect(CropListing.quantityFromKg(1250, 'kg'), 1250);
      expect(CropListing.quantityFromKg(1250, 'quintal'), 12.5);
      expect(CropListing.quantityFromKg(1250, 'ton'), 1.25);
    });
  });
}