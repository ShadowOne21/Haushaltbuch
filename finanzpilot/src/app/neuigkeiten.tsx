import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { useLoaded } from '@/bookkeeping/use-loaded';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { FormScreen } from '@/components/form-screen';
import { activityKinds } from '@/domain/activity';
import { formatDate } from '@/domain/date';
import type { Session } from '@/session/session';
import { useSession } from '@/session/session-provider';

const loadActivity = (session: Session) => session.activity().list();

export default function ActivityScreen() {
  const { session } = useSession();
  const router = useRouter();
  const { data, failed } = useLoaded(loadActivity);
  const [markFailed, setMarkFailed] = useState(false);

  useEffect(() => {
    if (data?.some(({ seen }) => !seen)) session.activity().markSeen().catch(() => setMarkFailed(true));
  }, [data, session]);

  return (
    <FormScreen>
      {(failed || markFailed) && <AppText color="expense">Die Neuigkeiten konnten nicht geladen werden.</AppText>}
      {data?.length === 0 && (
        <EmptyState
          icon={{ ios: 'bell', android: 'notifications' }}
          title="Nichts Neues"
          description="Hier steht, wenn ein Budget knapp wird, eine Zahlung fehlt, ein Abo teurer wird oder du ein Sparziel erreichst."
        />
      )}
      {data?.map(({ id, kind, text, createdOn, seen }) => (
        <ActionRow
          key={id}
          icon={activityKinds[kind].icon}
          title={text}
          description={`${formatDate(createdOn)}${seen ? '' : ' · neu'}`}
          onPress={() => router.push(activityKinds[kind].route)}
        />
      ))}
      <Button label="Mitteilungen einstellen" variant="ghost" onPress={() => router.push('/benachrichtigungen')} />
    </FormScreen>
  );
}
