import { router, useNavigation } from 'expo-router';
import { AskForm } from '@/asks/ask-form';
import { postAsk } from '@/server/operations';

export default function PostAsk() {
  const navigation = useNavigation();
  return (
    <AskForm
      heading="Post an Ask"
      saveLabel="Post Ask"
      onSave={async (details) => {
        await postAsk(details);
        // They may have gone back already, while it was posting.
        if (navigation.isFocused()) router.dismissTo('/my-asks');
      }}
    />
  );
}
