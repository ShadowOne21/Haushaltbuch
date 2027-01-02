import { StyleSheet, View } from 'react-native';

import { AppText } from './app-text';
import { IconButton } from './icon-button';

type PeriodPickerProps = { label: string; unit: 'Monat' | 'Jahr'; onShift: (by: -1 | 1) => void };

export function PeriodPicker({ label, unit, onShift }: PeriodPickerProps) {
  const [previous, next] = unit === 'Monat' ? ['Vorheriger', 'Nächster'] : ['Vorheriges', 'Nächstes'];
  return (
    <View style={styles.row}>
      <IconButton
        icon={{ ios: 'chevron.left', android: 'chevron_left' }}
        label={`${previous} ${unit}`}
        onPress={() => onShift(-1)}
      />
      <AppText variant="heading" style={styles.label}>
        {label}
      </AppText>
      <IconButton
        icon={{ ios: 'chevron.right', android: 'chevron_right' }}
        label={`${next} ${unit}`}
        onPress={() => onShift(1)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1, textAlign: 'center' },
});
