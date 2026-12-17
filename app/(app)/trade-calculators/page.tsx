import { PageHeader } from '@/components/ui';
import CalculatorList from './calculator-list';
import { CARDS } from './cards';

export const metadata = { title: 'Calculators · Scope Iron Pro' };

export default function CalculatorsPage() {
  return (
    <>
      <PageHeader title="Calculators" subtitle="Price a job, size it, or work out what to bill." back={{ href: '/', label: 'Back to Command Center' }} />
      <CalculatorList cards={CARDS} />
    </>
  );
}
